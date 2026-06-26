import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Plus, Search, UserCheck, LayoutList, Calendar, AlertTriangle, Upload, Hammer, FileText } from 'lucide-react';
import LeadsTable from '@/components/leads/LeadsTable';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Link } from 'react-router-dom';
import LeadsByRepChart from '@/components/leads/LeadsByRepChart';
import LeadDetailDialog from '@/components/leads/LeadDetailDialog';
import FollowUpCalendar from '@/components/leads/FollowUpCalendar';
import BulkImportDialog from '@/components/leads/BulkImportDialog';
import UpcomingActivities from '@/components/leads/UpcomingActivities';
import LeadsSummaryCard from '@/components/leads/LeadsSummaryCard';

const DEFAULT_RENOVATION_TYPES = ['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build', 'Full Kitchen Renovation', 'Miscellaneous Fees', 'Tub to Shower Conversion', 'Tile Install'];
const SOURCES = ['Walk-in', 'Phone', 'Online', 'Home Depot', 'Referral', 'Other'];
const LEAD_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity', 'Cancelled'];

const STATUS_COLORS = {
  New: 'bg-blue-50 text-blue-700',
  'In Progress': 'bg-amber-50 text-amber-700',
  'On Hold': 'bg-slate-100 text-slate-700',
  Pending: 'bg-purple-50 text-purple-700',
  Lost: 'bg-red-50 text-red-700',
  Sold: 'bg-emerald-50 text-emerald-700',
  'No Opportunity': 'bg-slate-100 text-slate-700',
};

const CANADIAN_REGIONS = ['Alberta','British Columbia','Manitoba','New Brunswick','Newfoundland and Labrador','Northwest Territories','Nova Scotia','Nunavut','Ontario','Prince Edward Island','Quebec','Saskatchewan','Yukon'];

const EMPTY_FORM = {
  booking_id: '',
  customer_name: '',
  email: '',
  phone: '',
  address: '',
  renovation_type: '',
  project_type: '',
  region: '',
  store_number: '',
  store_name: '',
  assigned_to_email: '',
  assigned_to_name: '',
  status: 'New',
  notes: '',
  source: '',
  site_visit_date: '',
};

export default function Leads() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [currentUser, setCurrentUser] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedLead, setSelectedLead] = useState(null);
  const [activeView, setActiveView] = useState('leads');
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [quotePrompt, setQuotePrompt] = useState(null); // { leadId, quoteId }
  const [showQuoteDialog, setShowQuoteDialog] = useState(false);
  const [selectedLeadForQuote, setSelectedLeadForQuote] = useState(null);
  const [creatingQuoteFromLead, setCreatingQuoteFromLead] = useState(false);
  const queryClient = useQueryClient();

  const { data: renoSettings = [] } = useQuery({
    queryKey: ['appSettings', 'renovation_types'],
    queryFn: () => base44.entities.AppSettings.filter({ key: 'renovation_types' }),
  });

  const RENOVATION_TYPES = renoSettings.length > 0
    ? (() => { try { return JSON.parse(renoSettings[0].value); } catch { return DEFAULT_RENOVATION_TYPES; } })()
    : DEFAULT_RENOVATION_TYPES;

  useEffect(() => {
    base44.auth.me().then(setCurrentUser);
  }, []);

  const isAdmin = currentUser?.role === 'admin';

  // Fetch all leads
  const { data: leads = [], isLoading } = useQuery({
    queryKey: ['leads', currentUser?.email],
    queryFn: () => {
      if (!currentUser) return [];
      if (isAdmin) return base44.entities.Lead.list('-created_date', 500);
      return base44.entities.Lead.filter({ assigned_to_email: currentUser.email }, '-created_date', 500);
    },
    enabled: !!currentUser,
  });

  // Fetch all quotes (to display on lead cards)
  const { data: allQuotes = [] } = useQuery({
    queryKey: ['quotes-for-leads'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch all reports (for progress tracking)
  const { data: allReports = [] } = useQuery({
    queryKey: ['reports-for-leads'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch all material orders (for progress tracking)
  const { data: allMaterialOrders = [] } = useQuery({
    queryKey: ['material-orders-for-leads'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch all activity logs (to display on lead cards)
  const { data: allActivityLogs = [] } = useQuery({
    queryKey: ['activity-logs-for-leads'],
    queryFn: () => base44.entities.QuoteActivityLog.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch stores for the form
  const { data: stores = [] } = useQuery({
    queryKey: ['stores'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 100),
  });

  // Fetch all users (for admin assignment)
  const { data: allUsers = [] } = useQuery({
    queryKey: ['users'],
    queryFn: () => base44.entities.User.list(),
    enabled: isAdmin,
  });

  const salesReps = allUsers.filter(u => u.role !== 'admin');

  // Auto-assign: match by store number first, then region, then all reps (fewest leads wins)
  const autoAssign = (region, storeNumber) => {
    if (!salesReps.length) return { email: '', name: '' };

    // 1. Reps with this store in their assigned_stores
    const storeReps = storeNumber
      ? salesReps.filter(r => (r.assigned_stores || []).includes(storeNumber))
      : [];
    // 2. Fallback: reps in the same region
    const regionReps = salesReps.filter(r => r.region === region);
    // 3. Final fallback: all reps
    const eligibleReps = storeReps.length > 0 ? storeReps : regionReps.length > 0 ? regionReps : salesReps;

    // Pick the rep with fewest leads
    const repCounts = {};
    eligibleReps.forEach(r => { repCounts[r.email] = 0; });
    leads.forEach(l => {
      if (l.assigned_to_email && repCounts[l.assigned_to_email] !== undefined) {
        repCounts[l.assigned_to_email]++;
      }
    });

    const minRep = eligibleReps.reduce((prev, curr) =>
      (repCounts[curr.email] || 0) < (repCounts[prev.email] || 0) ? curr : prev
    );

    return { email: minRep.email, name: minRep.full_name };
  };

  const createMutation = useMutation({
    mutationFn: async (data) => {
      const lead = await base44.entities.Lead.create(data);
      if (data.site_visit_date) {
        const res = await base44.functions.invoke('createQuoteFromLead', { lead_id: lead.id });
        const quoteId = res?.data?.quote_id || res?.data?.quoteId;
        return { lead, quoteId };
      }
      return { lead, quoteId: null };
    },
    onSuccess: ({ lead, quoteId }) => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      closeForm();
      if (quoteId) setQuotePrompt({ leadId: lead.id, quoteId });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Lead.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['leads'] }); closeForm(); },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Lead.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['leads'] }),
  });

  const openCreate = () => {
    setEditingLead(null);
    setForm({
      ...EMPTY_FORM,
      // Pre-assign to self if sales rep
      assigned_to_email: !isAdmin && currentUser ? currentUser.email : '',
      assigned_to_name: !isAdmin && currentUser ? currentUser.full_name : '',
    });
    setShowForm(true);
  };

  const openEdit = async (lead) => {
    // Fetch lead number if not present (for backwards compatibility)
    let leadNumber = lead.lead_number;
    if (!leadNumber && lead.id) {
      try {
        const res = await base44.functions.invoke('generateLeadNumber');
        leadNumber = res.data.lead_number;
      } catch (err) {
        console.error('Failed to generate lead number for existing lead:', err);
      }
    }
    setEditingLead(lead);
    setForm({
      booking_id: lead.booking_id || '',
      customer_name: lead.customer_name || '',
      email: lead.email || '',
      phone: lead.phone || '',
      address: lead.address || '',
      renovation_type: lead.renovation_type || '',
      project_type: lead.project_type || '',
      region: lead.region || '',
      store_number: lead.store_number || '',
      store_name: lead.store_name || '',
      assigned_to_email: lead.assigned_to_email || '',
      assigned_to_name: lead.assigned_to_name || '',
      status: lead.status || 'New',
      notes: lead.notes || '',
      source: lead.source || '',
      site_visit_date: lead.site_visit_date || '',
      lead_number: leadNumber || '',
    });
    setShowForm(true);
  };

  const closeForm = () => { setShowForm(false); setEditingLead(null); setDuplicateWarning(null); };

  const handleCreateQuoteFromLead = async () => {
    if (!selectedLeadForQuote) return;
    setCreatingQuoteFromLead(true);
    try {
      const res = await base44.functions.invoke('createQuoteFromLead', { lead_id: selectedLeadForQuote.id });
      if (res.data?.success) {
        setQuotePrompt({ leadId: selectedLeadForQuote.id, quoteId: res.data.quote_id });
        setShowQuoteDialog(false);
        setSelectedLeadForQuote(null);
      } else if (res.data?.skipped) {
        // Quote already exists
        const quotes = await base44.entities.Quote.filter({ lead_id: selectedLeadForQuote.booking_id || selectedLeadForQuote.id });
        if (quotes.length > 0) {
          setQuotePrompt({ leadId: selectedLeadForQuote.id, quoteId: quotes[0].id });
          setShowQuoteDialog(false);
        }
      }
    } catch (e) {
      console.error('Failed to create quote from lead:', e);
    } finally {
      setCreatingQuoteFromLead(false);
    }
  };

  const handleStoreChange = (storeNum) => {
    const store = stores.find(s => s.store_number === storeNum);
    const assigned = autoAssign(form.region, storeNum);
    setForm(p => ({
      ...p,
      store_number: storeNum,
      store_name: store?.store_name || '',
      assigned_to_email: assigned.email,
      assigned_to_name: assigned.name,
    }));
  };

  const handleRegionChange = (region) => {
    const assigned = autoAssign(region, form.store_number);
    setForm(p => ({
      ...p,
      region,
      assigned_to_email: assigned.email,
      assigned_to_name: assigned.name,
    }));
  };

  const handleSubmit = async () => {
    if (!form.customer_name.trim() || !form.booking_id.trim() || !form.email.trim() || !form.address.trim() || !form.store_number) return;
    if (editingLead) {
      updateMutation.mutate({ id: editingLead.id, data: form });
      return;
    }

    const nameLower = form.customer_name.toLowerCase().trim();
    const addrLower = form.address.toLowerCase().trim();

    // Exact duplicate: same name + same address
    if (nameLower && addrLower) {
      const exactDupe = leads.find(l =>
        l.customer_name?.toLowerCase().trim() === nameLower &&
        l.address?.toLowerCase().trim() === addrLower
      );
      if (exactDupe) {
        setDuplicateWarning(exactDupe);
        return;
      }
    }

    // Same name, different address → link as child under the earliest matching lead
    const parentLead = nameLower
      ? leads.find(l =>
          l.customer_name?.toLowerCase().trim() === nameLower &&
          !l.parent_lead_id // only link to top-level leads
        )
      : null;

    // Generate lead number for new leads
    let leadNumber = null;
    try {
      const res = await base44.functions.invoke('generateLeadNumber');
      leadNumber = res.data.lead_number;
    } catch (err) {
      console.error('Failed to generate lead number:', err);
    }

    createMutation.mutate({
      ...form,
      parent_lead_id: parentLead ? parentLead.id : undefined,
    });
  };

  const filtered = leads.filter(l => {
    const matchSearch = !search ||
      l.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
      l.email?.toLowerCase().includes(search.toLowerCase()) ||
      l.phone?.includes(search) ||
      l.assigned_to_name?.toLowerCase().includes(search.toLowerCase()) ||
      l.lead_number?.includes(search) ||
      l.booking_id?.includes(search);
    const matchStatus = statusFilter === 'All' || l.status === statusFilter;
    return matchSearch && matchStatus;
  });

  // Stats for admin
  const repStats = isAdmin ? salesReps.map(rep => ({
    ...rep,
    count: leads.filter(l => l.assigned_to_email === rep.email).length,
  })) : [];

  if (!currentUser) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Leads</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {filtered.length} {isAdmin ? 'total' : 'assigned'} leads
          </p>
          {filtered.length > 0 && filtered[0].lead_number && (
            <p className="text-xs text-muted-foreground mt-1">
              Lead numbers: #{filtered[0].lead_number} - #{filtered[filtered.length - 1].lead_number}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {/* View toggle */}
          <div className="flex bg-muted rounded-lg p-1 gap-1">
            <button
              onClick={() => setActiveView('leads')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                activeView === 'leads' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" /> Leads
            </button>
            <button
              onClick={() => setActiveView('calendar')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                activeView === 'calendar' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" /> Calendar
            </button>
          </div>
          {isAdmin && (
            <Button variant="outline" onClick={() => setShowImport(true)} className="gap-2">
              <Upload className="w-4 h-4" /> Import CSV
            </Button>
          )}
          <Button variant="outline" onClick={() => setShowQuoteDialog(true)} className="gap-2">
            <FileText className="w-4 h-4" /> Create Quote
          </Button>
          <Button onClick={openCreate} className="gap-2 shadow-lg shadow-primary/20">
            <Plus className="w-4 h-4" /> Add Lead
          </Button>
        </div>
      </div>

      {/* Calendar View */}
      {activeView === 'calendar' && (
        <FollowUpCalendar
          currentUser={currentUser}
          leads={leads}
          onLeadClick={setSelectedLead}
        />
      )}

      {activeView === 'leads' && <>
      {/* Admin: Leads by Rep Chart */}
      {isAdmin && salesReps.length > 0 && leads.length > 0 && (
        <LeadsByRepChart leads={leads} salesReps={salesReps} />
      )}

      {/* Upcoming Activities with Smart Summary */}
      <UpcomingActivities 
        currentUser={currentUser} 
        leads={leads} 
        isAdmin={isAdmin} 
        onLeadClick={setSelectedLead}
        showSummary
      />

      {/* Filters */}
      <Card className="p-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, email, phone, lead ID or lead #..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['All', ...LEAD_STATUSES].map(s => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  statusFilter === s
                    ? 'bg-secondary text-secondary-foreground shadow-sm'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Leads Table */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <UserCheck className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No leads found</p>
        </Card>
      ) : (
        <LeadsTable
          leads={filtered}
          allQuotes={allQuotes}
          allReports={allReports}
          allMaterialOrders={allMaterialOrders}
          isAdmin={isAdmin}
          onOpen={setSelectedLead}
          onEdit={openEdit}
          onDelete={id => deleteMutation.mutate(id)}
        />
      )}

      </> }

      {/* Bulk Import Dialog */}
      {isAdmin && (
        <BulkImportDialog
          open={showImport}
          onClose={() => setShowImport(false)}
          existingLeads={leads}
          salesReps={salesReps}
          stores={stores}
          onImportComplete={() => queryClient.invalidateQueries({ queryKey: ['leads'] })}
        />
      )}

      {/* Lead Detail Dialog */}
      <LeadDetailDialog
        lead={selectedLead}
        open={!!selectedLead}
        onClose={() => setSelectedLead(null)}
        currentUser={currentUser}
        onLeadUpdate={() => queryClient.invalidateQueries({ queryKey: ['leads'] })}
      />

      {/* Create Quote Dialog */}
      <Dialog open={showQuoteDialog} onOpenChange={setShowQuoteDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-primary" />
              Create Quote
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Select Existing Lead</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search leads by name, email, or booking ID..."
                  className="pl-10"
                  value={search || ''}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="max-h-64 overflow-y-auto border rounded-lg">
              {leads.filter(l => 
                !search || 
                l.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
                l.email?.toLowerCase().includes(search.toLowerCase()) ||
                l.booking_id?.includes(search)
              ).slice(0, 10).map(lead => (
                <button
                  key={lead.id}
                  onClick={() => setSelectedLeadForQuote(lead)}
                  className={`w-full p-3 text-left hover:bg-muted/50 transition-colors border-b last:border-b-0 ${
                    selectedLeadForQuote?.id === lead.id ? 'bg-primary/10' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-sm">{lead.customer_name}</p>
                      <p className="text-xs text-muted-foreground">{lead.email} • Booking ID: {lead.booking_id}</p>
                      <p className="text-xs text-muted-foreground mt-1">{lead.renovation_type} • {lead.store_number}</p>
                    </div>
                    <Badge variant={lead.status === 'Sold' ? 'default' : 'secondary'} className="text-xs">
                      {lead.status}
                    </Badge>
                  </div>
                </button>
              ))}
              {leads.length === 0 && (
                <div className="p-4 text-center text-sm text-muted-foreground">
                  No leads found
                </div>
              )}
            </div>
            {selectedLeadForQuote && (
              <div className="p-3 bg-primary/10 rounded-lg border border-primary/20">
                <p className="text-sm font-medium">Selected: {selectedLeadForQuote.customer_name}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {selectedLeadForQuote.renovation_type} • {selectedLeadForQuote.address}
                </p>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setShowQuoteDialog(false); setSelectedLeadForQuote(null); }}>
              Cancel
            </Button>
            <Link 
              to={selectedLeadForQuote ? `/quote/new?leadId=${selectedLeadForQuote.id}` : '#'}
              onClick={(e) => {
                if (!selectedLeadForQuote) {
                  e.preventDefault();
                  return;
                }
                handleCreateQuoteFromLead();
              }}
            >
              <Button disabled={!selectedLeadForQuote || creatingQuoteFromLead} className="gap-2">
                {creatingQuoteFromLead ? (
                  <>
                    <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    Creating...
                  </>
                ) : (
                  <>
                    <FileText className="w-4 h-4" /> Create Quote from Lead
                  </>
                )}
              </Button>
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quote Created Prompt Dialog */}
      <Dialog open={!!quotePrompt} onOpenChange={() => setQuotePrompt(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Hammer className="w-5 h-5 text-primary" />
              Quote Created!
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            A quote has been auto-created for this lead. What would you like to do next?
          </p>
          <div className="flex flex-col gap-3 mt-2">
            <Link to={`/quote/${quotePrompt?.quoteId}`} onClick={() => setQuotePrompt(null)}>
              <Button className="w-full gap-2">
                <Hammer className="w-4 h-4" /> Build Quote
              </Button>
            </Link>
            <Link to={`/quote/${quotePrompt?.quoteId}?loadTemplate=true`} onClick={() => setQuotePrompt(null)}>
              <Button variant="outline" className="w-full gap-2">
                <FileText className="w-4 h-4" /> Load from Template
              </Button>
            </Link>
            <Button variant="ghost" className="w-full" onClick={() => setQuotePrompt(null)}>
              Maybe Later
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-primary" />
              {editingLead ? 'Edit Lead' : 'Add Lead'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              {form.lead_number && (
                <div className="col-span-2">
                  <Label>Lead Number</Label>
                  <Input value={form.lead_number} readOnly className="bg-muted/50 font-mono" />
                </div>
              )}
              <div className="col-span-2">
                <Label>Customer Name *</Label>
                <Input value={form.customer_name} onChange={e => { setDuplicateWarning(null); setForm(p => ({ ...p, customer_name: e.target.value })); }} placeholder="Full name" />
              </div>
              <div>
                <Label>Lead ID *</Label>
                <Input value={form.booking_id} onChange={e => setForm(p => ({ ...p, booking_id: e.target.value }))} placeholder="e.g. 701697076" />
              </div>
              <div>
                <Label>Service Name</Label>
                <Input value={form.project_type} onChange={e => setForm(p => ({ ...p, project_type: e.target.value }))} placeholder="e.g. Supply & Install" />
              </div>
              <div>
                <Label>Email *</Label>
                <Input value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="email@example.com" />
              </div>
              <div>
                <Label>Phone</Label>
                <Input value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="(555) 555-5555" />
              </div>
              <div className="col-span-2">
                <Label>Address *</Label>
                <Input value={form.address} onChange={e => { setDuplicateWarning(null); setForm(p => ({ ...p, address: e.target.value })); }} placeholder="Full address" />
              </div>
              <div>
                <Label>Renovation Type</Label>
                <Select value={form.renovation_type} onValueChange={v => setForm(p => ({ ...p, renovation_type: v }))}>
                  <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                  <SelectContent>
                    {RENOVATION_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Source</Label>
                <Select value={form.source} onValueChange={v => setForm(p => ({ ...p, source: v }))}>
                  <SelectTrigger><SelectValue placeholder="Lead source" /></SelectTrigger>
                  <SelectContent>
                    {SOURCES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Region</Label>
                <Select value={form.region} onValueChange={handleRegionChange}>
                  <SelectTrigger><SelectValue placeholder="Select region" /></SelectTrigger>
                  <SelectContent>
                    {CANADIAN_REGIONS.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Store *</Label>
                <Select value={form.store_number} onValueChange={handleStoreChange}>
                  <SelectTrigger><SelectValue placeholder="Select store" /></SelectTrigger>
                  <SelectContent>
                    {stores.map(s => <SelectItem key={s.id} value={s.store_number}>{s.store_number} – {s.store_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Assign To (auto)</Label>
                <Select value={form.assigned_to_email} onValueChange={v => {
                  const rep = salesReps.find(r => r.email === v);
                  setForm(p => ({ ...p, assigned_to_email: v, assigned_to_name: rep?.full_name || '' }));
                }}>
                  <SelectTrigger><SelectValue placeholder="Sales rep" /></SelectTrigger>
                  <SelectContent>
                    {salesReps.map(r => <SelectItem key={r.id} value={r.email}>{r.full_name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {form.assigned_to_email && (
                  <p className="text-xs text-muted-foreground mt-1">Auto-assigned based on region</p>
                )}
              </div>
              <div>
                <Label>Status</Label>
                <Select value={form.status} onValueChange={v => setForm(p => ({ ...p, status: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LEAD_STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Site Visit Date</Label>
                <Input
                  type="date"
                  value={form.site_visit_date}
                  onChange={e => setForm(p => ({ ...p, site_visit_date: e.target.value }))}
                />
                {form.site_visit_date && !editingLead && (
                  <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                    <Hammer className="w-3 h-3" /> A quote will be auto-created for this lead
                  </p>
                )}
              </div>
              <div className="col-span-2">
                <Label>Notes</Label>
                <Input value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} placeholder="Additional notes..." />
              </div>
            </div>
          </div>
          {duplicateWarning && (
            <div className="flex items-start gap-3 p-3 bg-red-50 border border-red-200 rounded-lg text-sm">
              <AlertTriangle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold text-red-700">Duplicate lead detected</p>
                <p className="text-red-600 text-xs mt-0.5">
                  A lead for <strong>{duplicateWarning.customer_name}</strong> at <strong>{duplicateWarning.address}</strong> already exists (Status: {duplicateWarning.status}).
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeForm}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={!form.customer_name.trim() || !form.booking_id.trim() || !form.email.trim() || !form.address.trim() || !form.store_number || !!duplicateWarning || createMutation.isPending || updateMutation.isPending}>
              {editingLead ? 'Save Changes' : 'Add Lead'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}