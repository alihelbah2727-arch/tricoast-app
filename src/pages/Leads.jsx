import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Plus, Search, UserCheck, Phone, Mail, MapPin, Pencil, Trash2, PhoneCall, CalendarClock, ExternalLink, LayoutList, Calendar, AlertTriangle } from 'lucide-react';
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

const DEFAULT_RENOVATION_TYPES = ['3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build', 'Full Kitchen Renovation', 'Miscellaneous Fees', 'Tub to Shower Conversion', 'Tile Install'];
const SOURCES = ['Walk-in', 'Phone', 'Online', 'Referral', 'Other'];
const LEAD_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity'];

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
  customer_name: '',
  email: '',
  phone: '',
  address: '',
  renovation_type: '',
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

  // Auto-assign: round-robin among reps in the matching region, fallback to all reps
  const autoAssign = (region) => {
    if (!salesReps.length) return { email: '', name: '' };

    // Filter reps by region, fallback to all reps if none match
    const regionReps = salesReps.filter(r => r.region === region);
    const eligibleReps = regionReps.length > 0 ? regionReps : salesReps;

    // Count leads per eligible rep, pick the one with fewest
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

  const openEdit = (lead) => {
    setEditingLead(lead);
    setForm({
      customer_name: lead.customer_name || '',
      email: lead.email || '',
      phone: lead.phone || '',
      address: lead.address || '',
      renovation_type: lead.renovation_type || '',
      region: lead.region || '',
      store_number: lead.store_number || '',
      store_name: lead.store_name || '',
      assigned_to_email: lead.assigned_to_email || '',
      assigned_to_name: lead.assigned_to_name || '',
      status: lead.status || 'New',
      notes: lead.notes || '',
      source: lead.source || '',
    });
    setShowForm(true);
  };

  const closeForm = () => { setShowForm(false); setEditingLead(null); setDuplicateWarning(null); };

  const handleStoreChange = (storeNum) => {
    const store = stores.find(s => s.store_number === storeNum);
    setForm(p => ({
      ...p,
      store_number: storeNum,
      store_name: store?.store_name || '',
    }));
  };

  const handleRegionChange = (region) => {
    const assigned = autoAssign(region);
    setForm(p => ({
      ...p,
      region,
      assigned_to_email: assigned.email,
      assigned_to_name: assigned.name,
    }));
  };

  const handleSubmit = () => {
    if (!form.customer_name.trim()) return;
    if (editingLead) {
      updateMutation.mutate({ id: editingLead.id, data: form });
      return;
    }
    // Duplicate check: same name + address
    if (form.customer_name.trim() && form.address.trim()) {
      const duplicate = leads.find(l =>
        l.customer_name?.toLowerCase().trim() === form.customer_name.toLowerCase().trim() &&
        l.address?.toLowerCase().trim() === form.address.toLowerCase().trim()
      );
      if (duplicate) {
        setDuplicateWarning(duplicate);
        return;
      }
    }
    createMutation.mutate(form);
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
          {filtered.map(lead => (
            <Card
              key={lead.id}
              className="p-5 hover:shadow-md transition-shadow cursor-pointer"
              onClick={() => setSelectedLead(lead)}
            >
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="font-semibold text-sm">{lead.customer_name}</p>
                  {lead.renovation_type && (
                    <p className="text-xs text-muted-foreground">{lead.renovation_type}</p>
                  )}
                </div>
                <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[lead.status] || 'bg-muted text-muted-foreground'}`}>
                    {lead.status}
                  </span>
                  {isAdmin && (
                    <>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(lead)}>
                        <Pencil className="w-3 h-3" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate(lead.id)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </>
                  )}
                  {!isAdmin && (
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(lead)}>
                      <Pencil className="w-3 h-3" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 text-sm text-muted-foreground mb-3">
                {lead.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{lead.email}</span>
                  </div>
                )}
                {lead.phone && (
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span>{lead.phone}</span>
                  </div>
                )}
                {lead.address && (
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{lead.address}</span>
                  </div>
                )}
              </div>

              <div className="border-t pt-2 flex items-center justify-between">
                <div className="text-xs text-muted-foreground">
                  {lead.store_name && <span>Store: {lead.store_number}</span>}
                </div>
                {lead.assigned_to_name && (
                  <div className="flex items-center gap-1 text-xs font-medium text-secondary bg-secondary/10 px-2 py-0.5 rounded-full">
                    <UserCheck className="w-3 h-3" />
                    {lead.assigned_to_name}
                  </div>
                )}
              </div>

              {/* Quick action buttons */}
              <div className="mt-3 flex gap-2" onClick={e => e.stopPropagation()}>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 h-8 text-xs gap-1.5"
                  onClick={() => { setSelectedLead(lead); }}
                >
                  <PhoneCall className="w-3.5 h-3.5" /> Log Call
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1 h-8 text-xs gap-1.5"
                  onClick={() => { setSelectedLead(lead); }}
                >
                  <CalendarClock className="w-3.5 h-3.5" /> Follow-up
                </Button>
                {lead.email && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 h-8 text-xs gap-1.5"
                    onClick={() => { setSelectedLead(lead); }}
                  >
                    <Mail className="w-3.5 h-3.5" /> Email
                  </Button>
                )}
              </div>

              {lead.notes && (
                <p className="text-xs text-muted-foreground mt-2 italic line-clamp-2">{lead.notes}</p>
              )}
            </Card>
          ))}
        </div>
      )}

      </> }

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
              <div className="col-span-2">
                <Label>Customer Name *</Label>
                <Input value={form.customer_name} onChange={e => { setDuplicateWarning(null); setForm(p => ({ ...p, customer_name: e.target.value })); }} placeholder="Full name" />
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