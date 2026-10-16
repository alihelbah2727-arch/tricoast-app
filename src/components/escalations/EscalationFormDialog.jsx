import React from 'react';
import { FileText, User, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
export const STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed'];

export default function EscalationFormDialog({
  open, onOpenChange, editing, form, setForm,
  leadSearch, setLeadSearch, filteredLeads,
  onSelectLead, onClearLead,
  quoteSearch, setQuoteSearch, customerSearch, setCustomerSearch,
  filteredQuotes, filteredCustomers,
  onSelectQuote, onSelectCustomer, onClearQuote, onClearCustomer,
  onSave, saving,
}) {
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

          {/* Link to Lead */}
          <div>
            <Label className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> Link to Lead</Label>
            <div className="relative">
              <Input
                value={leadSearch}
                onChange={e => { setLeadSearch(e.target.value); if (form.linked_lead_id) onClearLead(); }}
                placeholder="Search by lead number, customer, email or address..."
              />
              {form.linked_lead_id && (
                <button onClick={onClearLead} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground">✕</button>
              )}
            </div>
            {leadSearch && !form.linked_lead_id && filteredLeads.length > 0 && (
              <div className="border rounded-lg mt-1 max-h-40 overflow-y-auto bg-white shadow-md z-10">
                {filteredLeads.map(l => (
                  <button key={l.id} onClick={() => onSelectLead(l)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-muted/50 border-b last:border-0">
                    {l.lead_number && <span className="font-mono text-primary text-xs mr-2">#{l.lead_number}</span>}
                    <span className="font-medium">{l.customer_name}</span>
                    {l.lead_type && <span className="text-muted-foreground ml-1 text-xs">· {l.lead_type}</span>}
                    {l.address && <span className="text-muted-foreground ml-1 text-xs">· {l.address}</span>}
                  </button>
                ))}
              </div>
            )}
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
                {form.linked_lead_id ? 'No quotes found for this lead.' : 'No quotes found.'}
              </p>
            )}
            {form.linked_quote_id && (
              <p className="text-xs text-emerald-600 mt-1 flex items-center gap-1">✓ Linked to quote {form.quote_number}</p>
            )}
          </div>

          {/* Link to Customer */}
          <div>
            <Label className="flex items-center gap-1"><User className="w-3.5 h-3.5" /> Link to Customer</Label>
            <div className="relative">
              <Input
                value={customerSearch}
                onChange={e => { setCustomerSearch(e.target.value); if (form.linked_customer_id) onClearCustomer(); }}
                placeholder="Search by customer name or email..."
              />
              {form.linked_customer_id && (
                <button onClick={onClearCustomer} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground">✕</button>
              )}
            </div>
            {customerSearch && !form.linked_customer_id && filteredCustomers.length > 0 && (
              <div className="border rounded-lg mt-1 max-h-40 overflow-y-auto bg-white shadow-md z-10">
                {filteredCustomers.map(c => (
                  <button key={c.id} onClick={() => onSelectCustomer(c)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-muted/50 border-b last:border-0">
                    <span className="font-medium">{c.name}</span>
                    {c.email && <span className="text-muted-foreground ml-1 text-xs">· {c.email}</span>}
                  </button>
                ))}
              </div>
            )}
            {form.linked_customer_id && (
              <p className="text-xs text-emerald-600 mt-1 flex items-center gap-1">✓ Linked to customer</p>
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