import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Plus, AlertTriangle, Search, ExternalLink, FileText, User, ChevronDown, Wrench, CheckCircle2, Clock, Circle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import EscalationQuoteSummary from '@/components/escalations/EscalationQuoteSummary';

const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
const STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed'];

const PRIORITY_COLORS = {
  Low: 'bg-slate-100 text-slate-700',
  Medium: 'bg-amber-50 text-amber-700',
  High: 'bg-orange-50 text-orange-700',
  Critical: 'bg-red-50 text-red-700',
};

const STATUS_COLORS = {
  Open: 'bg-blue-50 text-blue-700',
  'In Progress': 'bg-amber-50 text-amber-700',
  Resolved: 'bg-emerald-50 text-emerald-700',
  Closed: 'bg-slate-100 text-slate-600',
};

const EMPTY_FORM = {
  title: '',
  customer_name: '',
  quote_number: '',
  linked_quote_id: '',
  linked_customer_id: '',
  description: '',
  priority: 'Medium',
  status: 'Open',
  assigned_to: '',
  date_raised: new Date().toISOString().split('T')[0],
  date_resolved: '',
  resolution_notes: '',
};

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

function JobIssuesPanel() {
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

export default function Escalations() {
  const [activeTab, setActiveTab] = useState('escalations');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [expandedId, setExpandedId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [quoteSearch, setQuoteSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const { data: escalations = [], isLoading } = useQuery({
    queryKey: ['escalations'],
    queryFn: () => base44.entities.Escalation.list('-created_date', 200),
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['quotes-escalation-lookup'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ['customers-escalation-lookup'],
    queryFn: () => base44.entities.Customer.list('-created_date', 500),
  });

  // Build lookup maps for display on cards
  const quoteMap = useMemo(() => {
    const m = {};
    quotes.forEach(q => { m[q.id] = q; });
    return m;
  }, [quotes]);

  const customerMap = useMemo(() => {
    const m = {};
    customers.forEach(c => { m[c.id] = c; });
    return m;
  }, [customers]);

  const filteredQuotes = useMemo(() => {
    if (!quoteSearch) return quotes.slice(0, 20);
    const q = quoteSearch.toLowerCase();
    return quotes.filter(qu =>
      qu.quote_number?.toLowerCase().includes(q) ||
      qu.customer_name?.toLowerCase().includes(q) ||
      qu.renovation_type?.toLowerCase().includes(q)
    ).slice(0, 20);
  }, [quotes, quoteSearch]);

  const filteredCustomers = useMemo(() => {
    if (!customerSearch) return customers.slice(0, 20);
    const q = customerSearch.toLowerCase();
    return customers.filter(c =>
      c.name?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q)
    ).slice(0, 20);
  }, [customers, customerSearch]);

  const saveMutation = useMutation({
    mutationFn: (data) => editing
      ? base44.entities.Escalation.update(editing.id, data)
      : base44.entities.Escalation.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['escalations'] });
      setShowForm(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      setQuoteSearch('');
      setCustomerSearch('');
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setQuoteSearch('');
    setCustomerSearch('');
    setShowForm(true);
  };

  const openEdit = (e) => {
    setEditing(e);
    setForm({
      title: e.title || '',
      customer_name: e.customer_name || '',
      quote_number: e.quote_number || '',
      linked_quote_id: e.linked_quote_id || '',
      linked_customer_id: e.linked_customer_id || '',
      description: e.description || '',
      priority: e.priority || 'Medium',
      status: e.status || 'Open',
      assigned_to: e.assigned_to || '',
      date_raised: e.date_raised || '',
      date_resolved: e.date_resolved || '',
      resolution_notes: e.resolution_notes || '',
    });
    const linkedQuote = e.linked_quote_id ? quoteMap[e.linked_quote_id] : null;
    setQuoteSearch(linkedQuote ? `${linkedQuote.quote_number} – ${linkedQuote.customer_name}` : '');
    const linkedCustomer = e.linked_customer_id ? customerMap[e.linked_customer_id] : null;
    setCustomerSearch(linkedCustomer ? linkedCustomer.name : '');
    setShowForm(true);
  };

  const handleSelectQuote = (quote) => {
    setForm(p => ({
      ...p,
      linked_quote_id: quote.id,
      quote_number: quote.quote_number,
      customer_name: p.customer_name || quote.customer_name,
    }));
    setQuoteSearch(`${quote.quote_number} – ${quote.customer_name}`);
  };

  const handleSelectCustomer = (customer) => {
    setForm(p => ({
      ...p,
      linked_customer_id: customer.id,
      customer_name: p.customer_name || customer.name,
    }));
    setCustomerSearch(customer.name);
  };

  const clearQuote = () => {
    setForm(p => ({ ...p, linked_quote_id: '', quote_number: '' }));
    setQuoteSearch('');
  };

  const clearCustomer = () => {
    setForm(p => ({ ...p, linked_customer_id: '' }));
    setCustomerSearch('');
  };

  const filtered = escalations.filter(e => {
    const matchSearch = !search ||
      e.title?.toLowerCase().includes(search.toLowerCase()) ||
      e.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
      e.quote_number?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'All' || e.status === statusFilter;
    return matchSearch && matchStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Escalations</h1>
          <p className="text-sm text-muted-foreground mt-1">Track and manage escalated project issues</p>
        </div>
        {activeTab === 'escalations' && (
          <Button onClick={openCreate} className="gap-2">
            <Plus className="w-4 h-4" /> New Escalation
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-muted rounded-lg w-fit">
        <button onClick={() => setActiveTab('escalations')}
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${activeTab === 'escalations' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
          Escalations
        </button>
        <button onClick={() => setActiveTab('job-issues')}
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5 ${activeTab === 'job-issues' ? 'bg-white text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
          <Wrench className="w-3.5 h-3.5" /> Contractor Issues
        </button>
      </div>

      {activeTab === 'job-issues' && <JobIssuesPanel />}

      {activeTab === 'escalations' && <>
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search by title, customer or quote..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {['All', ...STATUSES].map(s => (
              <button key={s} onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${statusFilter === s ? 'bg-secondary text-secondary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
                {s}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <AlertTriangle className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No escalations found</p>
        </Card>
      ) : (
        <div className="grid gap-3">
          {filtered.map(e => {
            const linkedQuote = e.linked_quote_id ? quoteMap[e.linked_quote_id] : null;
            const linkedCustomer = e.linked_customer_id ? customerMap[e.linked_customer_id] : null;
            const isExpanded = expandedId === e.id;
            return (
              <Card key={e.id} className="overflow-hidden hover:shadow-md transition-shadow">
                <div
                  className="p-4 cursor-pointer"
                  onClick={() => setExpandedId(isExpanded ? null : e.id)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${PRIORITY_COLORS[e.priority] || 'bg-muted text-muted-foreground'}`}>{e.priority}</span>
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLORS[e.status] || 'bg-muted text-muted-foreground'}`}>{e.status}</span>
                        {e.quote_number && <span className="text-xs font-mono text-primary">{e.quote_number}</span>}
                      </div>
                      <h3 className="font-semibold text-sm">{e.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{e.customer_name}</p>
                      {e.description && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{e.description}</p>}
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <div className="text-right text-xs text-muted-foreground">
                        {e.date_raised && <p>Raised: {format(new Date(e.date_raised), 'MMM d, yyyy')}</p>}
                        {e.assigned_to && <p className="mt-0.5">Assigned: {e.assigned_to}</p>}
                      </div>
                      <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-border px-4 py-4 bg-muted/20">
                    <div className={`grid gap-6 ${e.linked_quote_id ? 'lg:grid-cols-2' : 'grid-cols-1'}`}>
                      <div className="space-y-3">
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Issue Details</p>
                        {e.description && (
                          <p className="text-sm text-foreground leading-relaxed">{e.description}</p>
                        )}
                        {(e.status === 'Resolved' || e.status === 'Closed') && e.resolution_notes && (
                          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                            <p className="text-xs font-semibold text-emerald-700 mb-1">Resolution</p>
                            <p className="text-xs text-emerald-700">{e.resolution_notes}</p>
                            {e.date_resolved && <p className="text-xs text-emerald-600 mt-1">Resolved: {format(new Date(e.date_resolved), 'MMM d, yyyy')}</p>}
                          </div>
                        )}
                        <div className="flex items-center gap-3 flex-wrap pt-1" onClick={ev => ev.stopPropagation()}>
                          <Button size="sm" variant="outline" onClick={() => openEdit(e)}>Edit Escalation</Button>
                          {linkedCustomer && (
                            <button
                              onClick={() => navigate('/customers')}
                              className="flex items-center gap-1 text-xs text-purple-600 hover:text-purple-800 font-medium"
                            >
                              <User className="w-3 h-3" /> View Customer <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      {e.linked_quote_id && (
                        <div className="space-y-3" onClick={ev => ev.stopPropagation()}>
                          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Linked Quote & History</p>
                          <EscalationQuoteSummary quoteId={e.linked_quote_id} />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
      </>}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Escalation' : 'New Escalation'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Title *</Label>
              <Input value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="Short description of the issue" />
            </div>

            {/* Link to Quote */}
            <div>
              <Label className="flex items-center gap-1"><FileText className="w-3.5 h-3.5" /> Link to Quote</Label>
              <div className="relative">
                <Input
                  value={quoteSearch}
                  onChange={e => { setQuoteSearch(e.target.value); if (form.linked_quote_id) clearQuote(); }}
                  placeholder="Search by quote number or customer..."
                />
                {form.linked_quote_id && (
                  <button onClick={clearQuote} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground">✕</button>
                )}
              </div>
              {quoteSearch && !form.linked_quote_id && filteredQuotes.length > 0 && (
                <div className="border rounded-lg mt-1 max-h-40 overflow-y-auto bg-white shadow-md z-10">
                  {filteredQuotes.map(q => (
                    <button key={q.id} onClick={() => handleSelectQuote(q)}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-muted/50 border-b last:border-0">
                      <span className="font-mono text-primary text-xs mr-2">{q.quote_number}</span>
                      <span className="font-medium">{q.customer_name}</span>
                      {q.renovation_type && <span className="text-muted-foreground ml-1 text-xs">· {q.renovation_type}</span>}
                    </button>
                  ))}
                </div>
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
                  onChange={e => { setCustomerSearch(e.target.value); if (form.linked_customer_id) clearCustomer(); }}
                  placeholder="Search by customer name or email..."
                />
                {form.linked_customer_id && (
                  <button onClick={clearCustomer} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground">✕</button>
                )}
              </div>
              {customerSearch && !form.linked_customer_id && filteredCustomers.length > 0 && (
                <div className="border rounded-lg mt-1 max-h-40 overflow-y-auto bg-white shadow-md z-10">
                  {filteredCustomers.map(c => (
                    <button key={c.id} onClick={() => handleSelectCustomer(c)}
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
              <div>
                <Label>Assigned To</Label>
                <Input value={form.assigned_to} onChange={e => setForm(p => ({ ...p, assigned_to: e.target.value }))} placeholder="Name or email" />
              </div>
            </div>
            <div>
              <Label>Description</Label>
              <Textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Detailed description of the issue..." rows={3} />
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
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button onClick={() => saveMutation.mutate(form)} disabled={!form.title || !form.customer_name || saveMutation.isPending}>
              {editing ? 'Save Changes' : 'Create Escalation'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}