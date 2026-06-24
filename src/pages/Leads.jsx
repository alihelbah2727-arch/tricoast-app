import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Plus, Search, UserCheck, LayoutList, Calendar, AlertTriangle, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import LeadsByRepChart from '@/components/leads/LeadsByRepChart';
import LeadDetailDialog from '@/components/leads/LeadDetailDialog';
import FollowUpCalendar from '@/components/leads/FollowUpCalendar';
import LeadCard from '@/components/leads/LeadCard';
import BulkImportDialog from '@/components/leads/BulkImportDialog';
import UpcomingActivities from '@/components/leads/UpcomingActivities';
import LeadsSummaryCard from '@/components/leads/LeadsSummaryCard';

const DEFAULT_RENOVATION_TYPES = ['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build', 'Full Kitchen Renovation', 'Miscellaneous Fees', 'Tub to Shower Conversion', 'Tile Install'];
const SOURCES = ['Walk-in', 'Phone', 'Online', 'Referral', 'Other'];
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
    mutationFn: (data) => base44.entities.Lead.create(data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['leads'] }); closeForm(); },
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
      lead_number: leadNumber || '',
    });
    setShowForm(true);
  };

  const closeForm = () => { setShowForm(false); setEditingLead(null); setDuplicateWarning(null); };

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
    if (!form.customer_name.trim()) return;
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
      l.assigned_to_name?.toLowerCase().includes(search.toLowerCase());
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
              placeholder="Search by name, email, phone or rep..."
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

      {/* Leads Grid */}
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.filter(l => !l.parent_lead_id).map(lead => {
            const children = filtered.filter(l => l.parent_lead_id === lead.id);
            return (
              <div key={lead.id} className="flex flex-col gap-2">
                <LeadCard
                  lead={lead}
                  isAdmin={isAdmin}
                  onOpen={setSelectedLead}
                  onEdit={openEdit}
                  onDelete={id => deleteMutation.mutate(id)}
                  quotes={allQuotes.filter(q => q.lead_id === lead.id)}
                  activityLogs={allActivityLogs.filter(a => a.quote_id && allQuotes.some(q => q.lead_id === lead.id && q.id === a.quote_id))}
                />
                {children.map(child => (
                  <div key={child.id} className="ml-4 pl-3 border-l-2 border-primary/30">
                    <LeadCard
                      lead={child}
                      isAdmin={isAdmin}
                      onOpen={setSelectedLead}
                      onEdit={openEdit}
                      onDelete={id => deleteMutation.mutate(id)}
                      isChild
                      quotes={allQuotes.filter(q => q.lead_id === child.id)}
                      activityLogs={allActivityLogs.filter(a => a.quote_id && allQuotes.some(q => q.lead_id === child.id && q.id === a.quote_id))}
                    />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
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
                <Label>Booking ID</Label>
                <Input value={form.booking_id} onChange={e => setForm(p => ({ ...p, booking_id: e.target.value }))} placeholder="e.g. 701697076" />
              </div>
              <div>
                <Label>Service Name</Label>
                <Input value={form.project_type} onChange={e => setForm(p => ({ ...p, project_type: e.target.value }))} placeholder="e.g. Supply & Install" />
              </div>
              <div>
                <Label>Email</Label>
                <Input value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} placeholder="email@example.com" />
              </div>
              <div>
                <Label>Phone</Label>
                <Input value={form.phone} onChange={e => setForm(p => ({ ...p, phone: e.target.value }))} placeholder="(555) 555-5555" />
              </div>
              <div className="col-span-2">
                <Label>Address</Label>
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
                <Label>Store</Label>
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
            <Button onClick={handleSubmit} disabled={!form.customer_name.trim() || !!duplicateWarning || createMutation.isPending || updateMutation.isPending}>
              {editingLead ? 'Save Changes' : 'Add Lead'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}