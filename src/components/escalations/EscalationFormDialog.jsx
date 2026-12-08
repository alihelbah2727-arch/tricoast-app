import React, { useState, useEffect } from 'react';
import { FileText, MapPin, ChevronsUpDown, ChevronDown, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandInput, CommandList, CommandEmpty, CommandItem } from '@/components/ui/command';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
export const STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed'];

export default function EscalationFormDialog({
  open, onOpenChange, editing, form, setForm,
  leadSearch, setLeadSearch, filteredLeads, leadsLoading = false,
  onSelectLead, onClearLead,
  quoteSearch, setQuoteSearch,
  filteredQuotes, quotesLoading = false,
  onSelectQuote, onClearQuote,
  onSave, saving,
}) {
  const [leadOpen, setLeadOpen] = useState(false);
  // Adding opens with the optional fields tucked away so the form stays short;
  // editing opens them so any detail already recorded is visible.
  const [showMore, setShowMore] = useState(!!editing);
  useEffect(() => { setShowMore(!!editing); }, [editing, open]);

  const handleLeadOpenChange = (next) => {
    setLeadOpen(next);
    // Dismissing the lead picker without choosing must not leave the typed
    // search text sitting in the field as if a lead had been selected.
    if (!next && !form.linked_lead_id) setLeadSearch('');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit Escalation' : 'New Escalation'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Title *</Label>
            <Input value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="Short description of the issue" />
          </div>

          {/* Link to Lead — combo box over every lead, searched on the server */}
          <div>
            <Label className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> Link to Lead</Label>
            <Popover open={leadOpen} onOpenChange={handleLeadOpenChange}>
              <div className="relative">
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={leadOpen}
                    className="w-full justify-between gap-2 pr-8 font-normal"
                  >
                    <span className={`truncate ${leadSearch ? '' : 'text-muted-foreground'}`}>
                      {leadSearch || 'Select a lead…'}
                    </span>
                    <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                {form.linked_lead_id && (
                  <button
                    type="button"
                    onClick={onClearLead}
                    aria-label="Clear linked lead"
                    className="absolute right-8 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground"
                  >
                    ✕
                  </button>
                )}
              </div>
              <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                <Command shouldFilter={false}>
                  <CommandInput
                    placeholder="Search all leads by number, customer, email, phone or address…"
                    value={leadSearch}
                    onValueChange={v => { if (form.linked_lead_id) onClearLead(); setLeadSearch(v); }}
                  />
                  <CommandList>
                    {leadsLoading ? (
                      <div className="flex items-center gap-2 px-3 py-3 text-xs text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching leads…
                      </div>
                    ) : (
                      <>
                        <CommandEmpty>No leads found.</CommandEmpty>
                        {filteredLeads.map(l => (
                          <CommandItem
                            key={l.id}
                            value={l.id}
                            onSelect={() => { onSelectLead(l); setLeadOpen(false); }}
                            className="flex flex-col items-start gap-0.5"
                          >
                            <span className="text-sm font-medium truncate w-full">
                              {l.lead_number && <span className="font-mono text-primary text-xs mr-2">#{l.lead_number}</span>}
                              {l.customer_name}
                            </span>
                            <span className="text-xs text-muted-foreground truncate w-full">
                              {[l.lead_type, l.email, l.address].filter(Boolean).join(' · ') || '—'}
                            </span>
                          </CommandItem>
                        ))}
                      </>
                    )}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            {form.linked_lead_id && (
              <p className="text-xs text-emerald-600 mt-1 flex items-center gap-1">✓ Linked to lead</p>
            )}
          </div>

          {/* Link to Quote */}
          <div>
            <Label className="flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> Link to Quote / Job</Label>
            <div className="relative">
              <Input
                value={quoteSearch}
                onChange={e => { setQuoteSearch(e.target.value); if (form.linked_quote_id) onClearQuote(); }}
                placeholder={form.linked_lead_id ? "Search this lead's quotes..." : 'Search by quote number or customer...'}
              />
              {form.linked_quote_id && (
                <button onClick={onClearQuote} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground">✕</button>
              )}
            </div>
            {quoteSearch && !form.linked_quote_id && filteredQuotes.length > 0 && (
              <div className="border rounded-lg mt-1 max-h-40 overflow-y-auto bg-white shadow-md z-10">
                {filteredQuotes.map(q => (
                  <button key={q.id} onClick={() => onSelectQuote(q)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-muted/50 border-b last:border-0">
                    <span className="font-mono text-primary text-xs mr-2">{q.quote_number}</span>
                    <span className="font-medium">{q.customer_name}</span>
                    {q.renovation_type && <span className="text-muted-foreground ml-1 text-xs">· {q.renovation_type}</span>}
                  </button>
                ))}
              </div>
            )}
            {quoteSearch && !form.linked_quote_id && filteredQuotes.length === 0 && (
              <p className="text-xs text-muted-foreground mt-1">
                {quotesLoading
                  ? 'Searching…'
                  : form.linked_lead_id ? 'No quotes found for this lead.' : 'No quotes found.'}
              </p>
            )}
            {form.linked_quote_id && (
              <p className="text-xs text-emerald-600 mt-1 flex items-center gap-1">✓ Linked to quote {form.quote_number}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Customer Name *</Label>
              <Input value={form.customer_name} onChange={e => setForm(p => ({ ...p, customer_name: e.target.value }))} placeholder="Customer name" />
            </div>
            <div>
              <Label>Quote Number</Label>
              <Input value={form.quote_number} onChange={e => setForm(p => ({ ...p, quote_number: e.target.value }))} placeholder="e.g. Q-12345" />
            </div>
            <div>
              <Label>Priority</Label>
              <Select value={form.priority} onValueChange={v => setForm(p => ({ ...p, priority: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{PRIORITIES.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={form.status} onValueChange={v => setForm(p => ({ ...p, status: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>Date Raised</Label>
              <Input type="date" value={form.date_raised} onChange={e => setForm(p => ({ ...p, date_raised: e.target.value }))} />
            </div>
          </div>
          <div>
            <Label>Description</Label>
            <Textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Detailed description of the issue..." rows={3} />
          </div>
          <button
            type="button"
            onClick={() => setShowMore(v => !v)}
            className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showMore ? 'rotate-180' : ''}`} />
            {showMore ? 'Hide additional details' : 'Additional details (optional)'}
          </button>
          {showMore && <>
          <div>
            <Label>Investigation</Label>
            <Textarea value={form.investigation} onChange={e => setForm(p => ({ ...p, investigation: e.target.value }))} placeholder="Investigation findings or steps taken..." rows={3} />
          </div>
          <div>
            <Label>Escalation Notes</Label>
            <Textarea value={form.escalation_notes} onChange={e => setForm(p => ({ ...p, escalation_notes: e.target.value }))} placeholder="Escalation notes captured during review..." rows={3} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Resolved Date</Label>
              <Input type="date" value={form.resolved_date} onChange={e => setForm(p => ({ ...p, resolved_date: e.target.value }))} />
            </div>
            <div>
              <Label>Validity</Label>
              <Select value={form.validity} onValueChange={v => setForm(p => ({ ...p, validity: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Valid">Valid</SelectItem>
                  <SelectItem value="Invalid">Invalid</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Resolution</Label>
            <Textarea value={form.resolution} onChange={e => setForm(p => ({ ...p, resolution: e.target.value }))} placeholder="Resolution summary..." rows={3} />
          </div>
          </>}
          {(form.status === 'Resolved' || form.status === 'Closed') && (
            <>
              <div>
                <Label>Date Resolved</Label>
                <Input type="date" value={form.date_resolved} onChange={e => setForm(p => ({ ...p, date_resolved: e.target.value }))} />
              </div>
              <div>
                <Label>Resolution Notes</Label>
                <Textarea value={form.resolution_notes} onChange={e => setForm(p => ({ ...p, resolution_notes: e.target.value }))} placeholder="How was this resolved?" rows={3} />
              </div>
            </>
          )}
        </div>
        {(!form.title || !form.customer_name) && (
          <p className="text-xs text-muted-foreground">Title and customer name are required.</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={onSave} disabled={!form.title || !form.customer_name || saving}>
            {editing ? 'Save Changes' : 'Create Escalation'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}