import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Plus, Search, Pencil, Trash2, Phone, Mail, MapPin, HardHat, Upload, FileText, X, Loader2, ExternalLink, Wrench, Users, User } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import ContractorProfilePanel from '@/components/contractors/ContractorProfilePanel';
import SubcontractorDetailPanel from '@/components/subcontractors/SubcontractorDetailPanel';
import ContractorFormDialog from '@/components/contractors/ContractorFormDialog';

const SUBCONTRACTOR_TRADES = ['Carpentry', 'Countertops', 'Electrical', 'Glass', 'HVAC', 'Labour', 'Multiple', 'Painting', 'Plumbing', 'Remediation', 'Tile'];

const TRADE_COLORS = {
  General: 'bg-slate-100 text-slate-700',
  Plumbing: 'bg-blue-100 text-blue-700',
  Electrical: 'bg-yellow-100 text-yellow-700',
  HVAC: 'bg-emerald-100 text-emerald-700',
  Carpentry: 'bg-amber-100 text-amber-700',
  Countertops: 'bg-purple-100 text-purple-700',
  Glass: 'bg-cyan-100 text-cyan-700',
  Labour: 'bg-stone-100 text-stone-700',
  Multiple: 'bg-gray-100 text-gray-700',
  Painting: 'bg-pink-100 text-pink-700',
  Remediation: 'bg-teal-100 text-teal-700',
  Tile: 'bg-indigo-100 text-indigo-700',
};

const EMPTY_FORM = { name: '', trade: 'General', email: '', phone: '', region: '', notes: '', documents: [] };

export default function ContractorsManagement() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === 'admin';
  const isScheduling = user?.role === 'scheduling';
  const canEdit = true;

  const [activeTab, setActiveTab] = useState('subcontractors');
  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('All');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [profileContractor, setProfileContractor] = useState(null);
  const [selectedSubcontractor, setSelectedSubcontractor] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);

  // Fetch contractors
  const { data: contractors = [], isLoading: loadingContractors } = useQuery({
    queryKey: ['contractors-mgmt'],
    queryFn: () => base44.entities.Contractor.list('-created_date', 500),
  });

  // Fetch subcontractors
  const { data: subcontractors = [], isLoading: loadingSubcontractors } = useQuery({
    queryKey: ['subcontractors-mgmt'],
    queryFn: () => base44.entities.Subcontractor.list('-created_date', 500),
  });

  // Fetch installers
  const { data: installers = [], isLoading: loadingInstallers } = useQuery({
    queryKey: ['installers-mgmt'],
    queryFn: () => base44.entities.Installer.list('-created_date', 500),
  });

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.Contractor.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contractors-mgmt'] });
      toast.success('Contractor added');
      setDialogOpen(false);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Contractor.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contractors-mgmt'] });
      toast.success('Contractor updated');
      setDialogOpen(false);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Contractor.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contractors-mgmt'] });
      toast.success('Contractor deleted');
      setDeleteConfirm(null);
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids) => Promise.all(ids.map(id => base44.entities.Contractor.delete(id))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contractors-mgmt'] });
      toast.success(`${selected.size} contractor(s) deleted`);
      setSelected(new Set());
      setBulkDeleteConfirm(false);
    },
  });

  const toggleSelect = (id) => setSelected(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const toggleSelectAll = () => {
    const currentFiltered = activeTab === 'subcontractors' ? filteredSubcontractors : [];
    if (selected.size === currentFiltered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(currentFiltered.map(c => c.id)));
    }
  };

  const openAdd = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setDialogOpen(true);
  };

  const handleSaveSubcontractor = async (form) => {
    if (editing) {
      await base44.entities.Subcontractor.update(editing.id, form);
      queryClient.invalidateQueries({ queryKey: ['subcontractors-mgmt'] });
      toast.success('Subcontractor updated');
    } else {
      await base44.entities.Subcontractor.create(form);
      queryClient.invalidateQueries({ queryKey: ['subcontractors-mgmt'] });
      toast.success('Subcontractor added');
    }
    setDialogOpen(false);
  };

  // Filter logic for each tab
  const filteredContractors = contractors.filter(c => {
    const matchSearch = !search || c.name?.toLowerCase().includes(search.toLowerCase()) || c.email?.toLowerCase().includes(search.toLowerCase());
    const matchTrade = tradeFilter === 'All' || c.trade === tradeFilter;
    return matchSearch && matchTrade;
  });

  const filteredSubcontractors = subcontractors.filter(s => {
    const matchSearch = !search || s.name?.toLowerCase().includes(search.toLowerCase()) || s.email?.toLowerCase().includes(search.toLowerCase()) || s.contact_person?.toLowerCase().includes(search.toLowerCase());
    const matchTrade = tradeFilter === 'All' || s.trade === tradeFilter;
    return matchSearch && matchTrade;
  });

  const filteredInstallers = installers.filter(i => {
    const matchSearch = !search || i.name?.toLowerCase().includes(search.toLowerCase()) || i.email?.toLowerCase().includes(search.toLowerCase());
    const matchTrade = tradeFilter === 'All' || i.trade === tradeFilter;
    return matchSearch && matchTrade;
  });

  const vendorMap = React.useMemo(() => {
    const map = {};
    subcontractors.forEach(s => { map[s.id] = s; });
    return map;
  }, [subcontractors]);

  const isLoading = loadingSubcontractors || loadingInstallers;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Contractors & Installers</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {subcontractors.length} subcontractor{subcontractors.length !== 1 ? 's' : ''} · {installers.length} installer{installers.length !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex gap-2">
          {selected.size > 0 && (
            <Button variant="destructive" onClick={() => setBulkDeleteConfirm(true)} className="gap-2">
              <Trash2 className="w-4 h-4" /> Delete ({selected.size})
            </Button>
          )}
          {canEdit && (
            <Button onClick={openAdd} className="gap-2">
              <Plus className="w-4 h-4" /> Add Contractor
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search by name or email..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {['All', ...SUBCONTRACTOR_TRADES].map(t => (
            <button
              key={t}
              onClick={() => setTradeFilter(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${tradeFilter === t ? 'bg-secondary text-secondary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b">
        <button
          onClick={() => setActiveTab('subcontractors')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === 'subcontractors' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
        >
          Subcontractors ({subcontractors.length})
        </button>
        <button
          onClick={() => setActiveTab('installers')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === 'installers' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
        >
          Installers ({installers.length})
        </button>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : activeTab === 'subcontractors' ? (
        filteredSubcontractors.length === 0 ? (
          <Card className="p-12 text-center">
            <HardHat className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
            <p className="text-muted-foreground">No subcontractors found</p>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 w-10">
                      <input type="checkbox" className="rounded"
                        checked={filteredSubcontractors.length > 0 && selected.size === filteredSubcontractors.length}
                        onChange={toggleSelectAll}
                      />
                    </th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Company Name</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Trade</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Contact</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Email</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Phone</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Region</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Installers</th>
                    {canEdit && <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredSubcontractors.map(c => (
                    <tr key={c.id} className={`border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer ${selected.has(c.id) ? 'bg-primary/5' : ''}`} onClick={(e) => { e.stopPropagation(); setSelectedSubcontractor(c); }}>
                      <td className="px-4 py-3" onClick={e => { e.stopPropagation(); toggleSelect(c.id); }}>
                        <input type="checkbox" className="rounded" checked={selected.has(c.id)} onChange={() => toggleSelect(c.id)} />
                      </td>
                      <td className="px-4 py-3 text-sm font-medium text-primary hover:underline">{c.name}</td>
                      <td className="px-4 py-3">
                        <Badge className={`text-xs ${TRADE_COLORS[c.trade] || TRADE_COLORS.General}`}>{c.trade || '—'}</Badge>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {c.contact_person ? (
                          <span className="flex items-center gap-1"><User className="w-3.5 h-3.5 shrink-0" />{c.contact_person}</span>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {c.email ? (
                          <a href={`mailto:${c.email}`} className="hover:text-primary flex items-center gap-1" onClick={e => e.stopPropagation()}>
                            <Mail className="w-3.5 h-3.5 shrink-0" />{c.email}
                          </a>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {c.phone ? (
                          <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5 shrink-0" />{c.phone}</span>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {c.region ? <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5 shrink-0" />{c.region}</span> : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={c.onboarding_status === 'Active' ? 'default' : 'secondary'} className="text-xs">
                          {c.onboarding_status || 'Onboarding'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {c.installers?.length > 0 ? (
                          <span className="flex items-center gap-1 text-xs text-blue-600">
                            <HardHat className="w-3.5 h-3.5" />{c.installers.length} installer{c.installers.length !== 1 ? 's' : ''}
                          </span>
                        ) : '—'}
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right" onClick={e => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(c)}>
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => setDeleteConfirm(c)}>
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      ) : (
        filteredInstallers.length === 0 ? (
          <Card className="p-12 text-center">
            <HardHat className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
            <p className="text-muted-foreground">No installers found</p>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Name</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Trade</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Vendor</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Email</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Phone</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Capacity</th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInstallers.map(inst => (
                    <tr key={inst.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 text-sm font-medium text-foreground">{inst.name}</td>
                      <td className="px-4 py-3">
                        <Badge className={`text-xs ${TRADE_COLORS[inst.trade] || TRADE_COLORS.General}`}>{inst.trade || '—'}</Badge>
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {vendorMap[inst.vendor_id]?.name || '—'}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {inst.email ? (
                          <a href={`mailto:${inst.email}`} className="hover:text-primary flex items-center gap-1" onClick={e => e.stopPropagation()}>
                            <Mail className="w-3.5 h-3.5 shrink-0" />{inst.email}
                          </a>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        {inst.phone ? (
                          <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5 shrink-0" />{inst.phone}</span>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">
                        <span className="text-xs">{inst.current_job_count || 0}/{inst.capacity || 5} jobs</span>
                      </td>
                      <td className="px-4 py-3">
                        {inst.is_restricted ? (
                          <Badge variant="destructive" className="text-xs">Restricted</Badge>
                        ) : inst.is_active ? (
                          <Badge variant="default" className="text-xs">Active</Badge>
                        ) : (
                          <Badge variant="secondary" className="text-xs">Inactive</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )
      )}

      {/* Add/Edit Dialog */}
      <ContractorFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        onSave={handleSaveSubcontractor}
        isSubcontractorTab={activeTab === 'subcontractors'}
      />

      {/* Contractor Profile Panel */}
      <ContractorProfilePanel
        contractor={profileContractor}
        open={!!profileContractor}
        onClose={() => setProfileContractor(null)}
      />

      {/* Subcontractor Detail Panel */}
      <SubcontractorDetailPanel
        subcontractor={selectedSubcontractor}
        open={!!selectedSubcontractor}
        onClose={() => setSelectedSubcontractor(null)}
      />

      {/* Bulk Delete Confirm Dialog */}
      <Dialog open={bulkDeleteConfirm} onOpenChange={setBulkDeleteConfirm}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete {selected.size} Contractor(s)</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">Are you sure you want to delete <strong>{selected.size}</strong> contractor(s)? This cannot be undone.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBulkDeleteConfirm(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => bulkDeleteMutation.mutate(Array.from(selected))} disabled={bulkDeleteMutation.isPending}>
              {bulkDeleteMutation.isPending ? 'Deleting...' : 'Delete All'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog open={!!deleteConfirm} onOpenChange={() => setDeleteConfirm(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Contractor</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">Are you sure you want to delete <strong>{deleteConfirm?.name}</strong>? This cannot be undone.</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteConfirm(null)}>Cancel</Button>
            <Button variant="destructive" onClick={() => deleteMutation.mutate(deleteConfirm.id)} disabled={deleteMutation.isPending}>Delete</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}