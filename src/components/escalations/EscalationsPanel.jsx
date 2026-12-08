import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Plus, AlertTriangle, Search, ChevronDown, Wrench, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { format } from 'date-fns';
import { toast } from 'sonner';
import EscalationQuoteSummary from '@/components/escalations/EscalationQuoteSummary';
import JobIssuesPanel from '@/components/escalations/JobIssuesPanel';
import EscalationFormDialog, { STATUSES } from '@/components/escalations/EscalationFormDialog';
import EscalationReportButton from '@/components/escalations/EscalationReportButton';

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

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const leadLabel = (l) => `${l.lead_number ? '#' + l.lead_number + ' – ' : ''}${l.customer_name || ''}${l.address ? ' – ' + l.address : ''}`;

const EMPTY_FORM = {
  title: '',
  customer_name: '',
  quote_number: '',
  linked_lead_id: '',
  linked_quote_id: '',
  description: '',
  investigation: '',
  escalation_notes: '',
  resolution: '',
  resolved_date: '',
  validity: 'Valid',
  priority: 'Medium',
  status: 'Open',
  date_raised: new Date().toISOString().split('T')[0],
  date_resolved: '',
  resolution_notes: '',
};

export default function EscalationsPanel({ embedded = false }) {
  const [activeTab, setActiveTab] = useState('escalations');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [expandedId, setExpandedId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [leadSearch, setLeadSearch] = useState('');
  const [quoteSearch, setQuoteSearch] = useState('');
  const queryClient = useQueryClient();

  const { data: escalations = [], isLoading } = useQuery({
    queryKey: ['escalations'],
    queryFn: () => base44.entities.Escalation.list('-created_date', 200),
  });

  // Quotes are searched server-side so every job is reachable, not just the newest page.
  const [debouncedQuoteSearch, setDebouncedQuoteSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuoteSearch(quoteSearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [quoteSearch]);

  const { data: quoteResults = [], isFetching: quotesLoading } = useQuery({
    queryKey: ['escalation-quote-search', form.linked_lead_id, debouncedQuoteSearch],
    queryFn: async () => {
      const query = {};
      if (form.linked_lead_id) query.lead_id = form.linked_lead_id;
      if (debouncedQuoteSearch) {
        const rx = { $regex: escapeRegex(debouncedQuoteSearch), $options: 'i' };
        query.$or = form.linked_lead_id
          ? [{ quote_number: rx }, { customer_name: rx }]
          : [{ quote_number: rx }, { customer_name: rx }, { renovation_type: rx }];
      }
      const page = await base44.entities.Quote.filter(query, { limit: 25, sort: '-created_date' });
      return page.items || [];
    },
    enabled: showForm && !form.linked_quote_id && (!!debouncedQuoteSearch || !!form.linked_lead_id),
  });

  const { data: leads = [] } = useQuery({
    queryKey: ['leads-escalation-lookup'],
    queryFn: () => base44.entities.Lead.list('-created_date', 500),
  });

  const leadMap = useMemo(() => {
    const m = {};
    leads.forEach(l => { m[l.id] = l; });
    return m;
  }, [leads]);

  // The lead combo box searches every lead on the server (the 500-record lookup
  // above only backs stored names in the list), so older leads stay reachable.
  const [debouncedLeadSearch, setDebouncedLeadSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedLeadSearch(leadSearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [leadSearch]);

  const { data: filteredLeads = [], isFetching: leadsLoading } = useQuery({
    queryKey: ['escalation-lead-search', debouncedLeadSearch],
    queryFn: async () => {
      const query = {};
      if (debouncedLeadSearch) {
        const rx = { $regex: escapeRegex(debouncedLeadSearch), $options: 'i' };
        query.$or = [
          { lead_number: rx },
          { customer_name: rx },
          { email: rx },
          { phone: rx },
          { address: rx },
        ];
      }
      const page = await base44.entities.Lead.filter(query, { limit: 25, sort: '-created_date' });
      return page.items || [];
    },
    enabled: showForm,
  });

  const saveMutation = useMutation({
    mutationFn: (data) => editing
      ? base44.entities.Escalation.update(editing.id, data)
      : base44.entities.Escalation.create(data),
    onSuccess: (saved) => {
      const wasEditing = !!editing;
      queryClient.invalidateQueries({ queryKey: ['escalations'] });
      setShowForm(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      setLeadSearch('');
      setQuoteSearch('');
      if (wasEditing) {
        toast.success('Escalation updated');
        return;
      }
      // A new escalation must be visible straight away, so clear any list filter
      // that would hide it and open it in place.
      setSearch('');
      setStatusFilter('All');
      setActiveTab('escalations');
      if (saved?.id) setExpandedId(saved.id);
      toast.success('Escalation created');
    },
    onError: (error) => {
      toast.error(error?.message || 'Could not save the escalation. Please try again.');
    },
  });

  const openCreate = () => {
    setEditing(null);
    // Stamp today's date at open time, not when the app loaded.
    setForm({ ...EMPTY_FORM, date_raised: new Date().toISOString().split('T')[0] });
    setLeadSearch('');
    setQuoteSearch('');
    setShowForm(true);
  };

  const openEdit = (e) => {
    setEditing(e);
    setForm({
      title: e.title || '',
      customer_name: e.customer_name || '',
      quote_number: e.quote_number || '',
      linked_lead_id: e.linked_lead_id || '',
      linked_quote_id: e.linked_quote_id || '',
      description: e.description || '',
      investigation: e.investigation || '',
      escalation_notes: e.escalation_notes || '',
      resolution: e.resolution || '',
      resolved_date: e.resolved_date || '',
      validity: e.validity || 'Valid',
      priority: e.priority || 'Medium',
      status: e.status || 'Open',
      date_raised: e.date_raised || '',
      date_resolved: e.date_resolved || '',
      resolution_notes: e.resolution_notes || '',
    });
    setQuoteSearch(e.linked_quote_id
      ? [e.quote_number, e.customer_name].filter(Boolean).join(' – ')
      : '');
    const linkedLead = e.linked_lead_id ? leadMap[e.linked_lead_id] : null;
    setLeadSearch(linkedLead ? leadLabel(linkedLead) : '');
    // A lead older than the 500-record lookup still needs its name shown.
    if (e.linked_lead_id && !linkedLead) {
      base44.entities.Lead.get(e.linked_lead_id)
        .then(l => setLeadSearch(leadLabel(l)))
        .catch(() => {});
    }
    setShowForm(true);
  };

  const handleSelectLead = (lead) => {
    // Selecting a lead restricts the quote picker to that lead's quotes.
    // Changing the lead clears any previously selected quote so it can't dangle.
    setForm(p => ({
      ...p,
      linked_lead_id: lead.id,
      linked_quote_id: '',
      quote_number: '',
      customer_name: p.customer_name || lead.customer_name || '',
    }));
    setLeadSearch(leadLabel(lead));
    setQuoteSearch('');
  };

  const clearLead = () => {
    setForm(p => ({ ...p, linked_lead_id: '', linked_quote_id: '', quote_number: '' }));
    setLeadSearch('');
    setQuoteSearch('');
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

  const clearQuote = () => {
    setForm(p => ({ ...p, linked_quote_id: '', quote_number: '' }));
    setQuoteSearch('');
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
          {embedded ? (
            <p className="text-sm text-muted-foreground">Track and manage escalated project issues</p>
          ) : (
            <>
              <h1 className="text-2xl font-bold">Escalations</h1>
              <p className="text-sm text-muted-foreground mt-1">Track and manage escalated project issues</p>
            </>
          )}
        </div>
        {activeTab === 'escalations' && (
          <div className="flex items-center gap-2">
            <EscalationReportButton />
            <Button onClick={openCreate} className="gap-2">
              <Plus className="w-4 h-4" /> New Escalation
            </Button>
          </div>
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
            const linkedLead = e.linked_lead_id ? leadMap[e.linked_lead_id] : null;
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
                        {e.validity && (
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${e.validity === 'Valid' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{e.validity}</span>
                        )}
                      </div>
                      <h3 className="font-semibold text-sm">{e.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">{e.customer_name}</p>
                      {e.description && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{e.description}</p>}
                    </div>
                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <div className="text-right text-xs text-muted-foreground">
                        {e.date_raised && <p>Raised: {format(new Date(e.date_raised), 'MMM d, yyyy')}</p>}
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
                        {linkedLead && (
                          <div className="flex items-start gap-1.5 text-xs">
                            <MapPin className="w-3.5 h-3.5 text-primary mt-0.5 shrink-0" />
                            <span className="text-muted-foreground">
                              Lead{' '}
                              {linkedLead.lead_number && <span className="font-mono text-primary">#{linkedLead.lead_number}</span>}
                              {linkedLead.lead_number && ' – '}
                              <span className="font-medium text-foreground">{linkedLead.customer_name}</span>
                              {linkedLead.address && <span className="text-muted-foreground"> · {linkedLead.address}</span>}
                            </span>
                          </div>
                        )}
                        {e.description && (
                          <p className="text-sm text-foreground leading-relaxed">{e.description}</p>
                        )}
                        {e.investigation && (
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Investigation</p>
                            <p className="text-sm text-foreground leading-relaxed">{e.investigation}</p>
                          </div>
                        )}
                        {e.escalation_notes && (
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Escalation Notes</p>
                            <p className="text-sm text-foreground leading-relaxed">{e.escalation_notes}</p>
                          </div>
                        )}
                        {e.resolution && (
                          <div>
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Resolution</p>
                            <p className="text-sm text-foreground leading-relaxed">{e.resolution}</p>
                          </div>
                        )}
                        {(e.resolved_date || e.validity) && (
                          <div className="flex items-center gap-3 flex-wrap text-xs">
                            {e.resolved_date && <span className="text-muted-foreground">Resolved: {format(new Date(e.resolved_date), 'MMM d, yyyy')}</span>}
                            {e.validity && (
                              <span className={`px-2 py-0.5 rounded-full font-semibold ${e.validity === 'Valid' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{e.validity}</span>
                            )}
                          </div>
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

      <EscalationFormDialog
        open={showForm}
        onOpenChange={setShowForm}
        editing={editing}
        form={form}
        setForm={setForm}
        leadSearch={leadSearch}
        setLeadSearch={setLeadSearch}
        filteredLeads={filteredLeads}
        leadsLoading={leadsLoading}
        onSelectLead={handleSelectLead}
        onClearLead={clearLead}
        quoteSearch={quoteSearch}
        setQuoteSearch={setQuoteSearch}
        filteredQuotes={quoteResults}
        quotesLoading={quotesLoading}
        onSelectQuote={handleSelectQuote}
        onClearQuote={clearQuote}
        onSave={() => saveMutation.mutate(form)}
        saving={saveMutation.isPending}
      />
    </div>
  );
}