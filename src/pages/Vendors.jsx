import React, { useState, useMemo, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Building2, Plus, Search, Upload, Download, ChevronRight, ChevronDown, GitBranch, ShieldCheck, AlertTriangle, CheckCircle, CornerDownRight, Trash2, Archive, ArchiveRestore, PowerOff, Filter, Users, Receipt } from 'lucide-react';
import { exportSubcontractorsWithInstallers } from '@/lib/exportSubcontractors';
import SubcontractorComplianceTracker from '@/components/subcontractors/SubcontractorComplianceTracker';
import SubcontractorInvoicesPanel from '@/components/finance/SubcontractorInvoicesPanel';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent } from '@/components/ui/card';
import { computeComplianceMetrics } from '@/lib/complianceMetrics';

const COMPLIANCE_STYLES = {
  Active:  'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Expired: 'bg-red-50 text-red-700 border-red-200',
};
import { toast } from 'sonner';
import SubcontractorFormDialog from '@/components/subcontractors/SubcontractorFormDialog';
import SubcontractorDetailPanel from '@/components/subcontractors/SubcontractorDetailPanel';
import BulkSubcontractorsUploadDialog from '@/components/subcontractors/BulkSubcontractorsUploadDialog';

const TRADE_COLORS = {
  Carpentry:    'bg-amber-50 text-amber-700 border-amber-200',
  Countertops:  'bg-stone-50 text-stone-700 border-stone-200',
  Electrical:   'bg-yellow-50 text-yellow-700 border-yellow-200',
  Glass:        'bg-cyan-50 text-cyan-700 border-cyan-200',
  HVAC:         'bg-emerald-50 text-emerald-700 border-emerald-200',
  Labour:       'bg-slate-50 text-slate-700 border-slate-200',
  Multiple:     'bg-purple-50 text-purple-700 border-purple-200',
  Painting:     'bg-rose-50 text-rose-700 border-rose-200',
  Plumbing:     'bg-blue-50 text-blue-700 border-blue-200',
  Remediation:  'bg-orange-50 text-orange-700 border-orange-200',
  Tile:         'bg-teal-50 text-teal-700 border-teal-200',
};

export default function Vendors() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [formDialog, setFormDialog] = useState(null); // null | 'create' | subcontractor obj
  const [bulkDialog, setBulkDialog] = useState(false);
  const [expandedParents, setExpandedParents] = useState({});
  const [statusFilter, setStatusFilter] = useState('active'); // 'active' | 'inactive' | 'archived' | 'all'
  const [tradeFilter, setTradeFilter] = useState('all');
  const [view, setView] = useState('list'); // 'list' | 'compliance' | 'invoices'
  const location = useLocation();

  // Launch the Add Subcontractor form when arriving from the HR Portal onboarding action.
  useEffect(() => {
    if (location.state?.startOnboarding === 'subcontractor') setFormDialog('create');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state?.startOnboarding]);

  // Open a specific view when a shortcut elsewhere (e.g. the Scheduling Hub's
  // Sub Docs button) links straight to the documents/compliance area.
  useEffect(() => {
    const requested = location.state?.view;
    if (requested === 'compliance' || requested === 'invoices' || requested === 'list') setView(requested);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state?.view]);

  const { data: subcontractors = [], isLoading } = useQuery({
    queryKey: ['subcontractors'],
    queryFn: () => base44.entities.Subcontractor.list('name', 500),
  });

  const { data: credentials = [] } = useQuery({
    queryKey: ['subcontractor-credentials'],
    queryFn: () => base44.entities.VendorCredential.filter({ owner_type: 'subcontractor' }),
  });

  const { data: installers = [] } = useQuery({
    queryKey: ['all-installers-compliance'],
    queryFn: () => base44.entities.Installer.list(null, 2000),
  });

  // Compliance metrics — shared with the Dashboard contractor compliance KPI so
  // both screens always show the same percentage.
  const complianceMetrics = useMemo(
    () => computeComplianceMetrics({ subcontractors, credentials, installers }),
    [credentials, subcontractors, installers],
  );

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.Subcontractor.create(data),
    onSuccess: (s) => {
      queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
      toast.success('Subcontractor added');
      setFormDialog(null);
      setSelected(s);
      // If newly created is a child, ensure parent is expanded
      if (s.parent_subcontractor_id) {
        setExpandedParents(prev => ({ ...prev, [s.parent_subcontractor_id]: true }));
      }
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Subcontractor.update(id, data),
    onSuccess: (s, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
      toast.success('Subcontractor updated');
      setFormDialog(null);
      if (selected?.id === id) setSelected(s);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.Subcontractor.delete(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
      toast.success('Subcontractor deleted');
      if (selected?.id === id) setSelected(null);
    },
    onError: () => toast.error('Failed to delete subcontractor'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Subcontractor.update(id, data),
    onSuccess: (s, { id }) => {
      queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
      toast.success('Subcontractor updated');
      if (selected?.id === id) setSelected(null);
    },
    onError: () => toast.error('Failed to update subcontractor'),
  });

  const handleSetInactive = (e, s) => {
    e.stopPropagation();
    statusMutation.mutate({ id: s.id, data: { is_active: false, archived: false } });
  };

  const handleSetActive = (e, s) => {
    e.stopPropagation();
    statusMutation.mutate({ id: s.id, data: { is_active: true, archived: false } });
  };

  const handleArchive = (e, s) => {
    e.stopPropagation();
    if (!window.confirm(`Archive "${s.name}"? They will be hidden from active views.`)) return;
    statusMutation.mutate({ id: s.id, data: { archived: true, is_active: false } });
  };

  const handleDelete = (e, s) => {
    e.stopPropagation();
    if (!window.confirm(`Delete "${s.name}"? This cannot be undone.`)) return;
    deleteMutation.mutate(s.id);
  };

  const handleSave = (form) => {
    if (formDialog && formDialog !== 'create') {
      updateMutation.mutate({ id: formDialog.id, data: form });
    } else {
      createMutation.mutate(form);
    }
  };

  const toggleParent = (parentId) => {
    setExpandedParents(prev => ({ ...prev, [parentId]: !prev[parentId] }));
  };

  const bulkMutation = useMutation({
    mutationFn: (rows) => Promise.all(rows.map(row => base44.entities.Subcontractor.create(row))),
    onSuccess: (results) => {
      queryClient.invalidateQueries({ queryKey: ['subcontractors'] });
      toast.success(`${results.length} subcontractor(s) imported successfully`);
      setBulkDialog(false);
    },
    onError: () => toast.error('Some records failed to import'),
  });

  const filtered = subcontractors.filter(s => {
    // Status filter
    if (statusFilter === 'active' && (s.archived || s.is_active === false)) return false;
    if (statusFilter === 'inactive' && (s.archived || s.is_active !== false)) return false;
    if (statusFilter === 'archived' && !s.archived) return false;
    // Trade filter
    if (tradeFilter !== 'all' && s.trade !== tradeFilter) return false;
    // Search filter — matches the subcontractor itself or any of its installers
    if (!search) return true;
    const q = search.toLowerCase();
    const installerMatch = (s.installers || []).some(i =>
      `${i.first_name || ''} ${i.last_name || ''}`.toLowerCase().includes(q) ||
      (i.name || '').toLowerCase().includes(q) ||
      (i.email || '').toLowerCase().includes(q) ||
      (i.phone || '').toLowerCase().includes(q)
    );
    return (
      (s.name || '').toLowerCase().includes(q) ||
      (s.trade || '').toLowerCase().includes(q) ||
      (s.region || '').toLowerCase().includes(q) ||
      (s.installer_name || '').toLowerCase().includes(q) ||
      (s.installer_email || '').toLowerCase().includes(q) ||
      installerMatch
    );
  });

  // Build display order: parents first, then their children indented beneath them
  const parents = filtered.filter(s => !s.parent_subcontractor_id);
  const orderedList = [];
  parents.forEach(parent => {
    const children = filtered.filter(s => s.parent_subcontractor_id === parent.id);
    // Also check unfiltered list for children (so expand toggle shows even if children are filtered out)
    const hasChildren = subcontractors.some(s => s.parent_subcontractor_id === parent.id);
    const isExpanded = expandedParents[parent.id] !== false; // default expanded
    orderedList.push({ ...parent, _isChild: false, _isExpanded: isExpanded, _hasChildren: hasChildren });
    if (isExpanded) {
      children.forEach(child => orderedList.push({ ...child, _isChild: true, _parentId: parent.id }));
    }
  });
  // Also include any children whose parent is filtered out (show them at top-level)
  const orphanChildren = filtered.filter(s => s.parent_subcontractor_id && !parents.some(p => p.id === s.parent_subcontractor_id));
  orphanChildren.forEach(c => orderedList.push({ ...c, _isChild: false }));

  return (
    <div className="flex h-[calc(100vh-80px)] overflow-hidden gap-0">
      {/* Left: Subcontractor list */}
      <div className="w-96 shrink-0 flex flex-col border-r bg-background overflow-hidden">
        <div className="p-4 border-b">
          <div className="flex items-center gap-2 mb-3">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Building2 className="w-5 h-5 text-primary shrink-0" />
              <h1 className="text-lg font-bold truncate">Subcontractors</h1>
            </div>
            <div className="flex gap-1.5 shrink-0">
              <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => exportSubcontractorsWithInstallers(subcontractors)}>
                <Download className="w-3.5 h-3.5" /> Export
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => setBulkDialog(true)}>
                <Upload className="w-3.5 h-3.5" /> Bulk
              </Button>
              <Button size="sm" className="gap-1.5 h-8 text-xs" onClick={() => setFormDialog('create')}>
                <Plus className="w-3.5 h-3.5" /> Add
              </Button>
            </div>
          </div>

          {/* View tabs: Subcontractors list · Compliance · Invoices */}
          <div className="flex gap-1 p-1 mb-3 rounded-xl border bg-muted/40">
            {[
              { id: 'list', label: 'Subcontractors', icon: Building2 },
              { id: 'compliance', label: 'Compliance', icon: ShieldCheck },
              { id: 'invoices', label: 'Invoices', icon: Receipt },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => { setView(id); if (id !== 'list') setSelected(null); }}
                className={`flex flex-1 items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium rounded-lg transition-all ${
                  view === id
                    ? 'bg-primary/10 text-primary ring-1 ring-primary/20'
                    : 'text-muted-foreground hover:text-foreground hover:bg-background'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>

          {/* Compliance Metrics */}
          <div className="grid grid-cols-2 gap-2 mb-3">
            <Card className="border-slate-300 bg-slate-50/50">
              <CardContent className="p-2.5">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-slate-700" />
                  <div>
                    <p className="text-xs font-medium text-slate-700">Active Subcontractors</p>
                    <p className="text-lg font-bold text-slate-700">{subcontractors.filter(s => !s.archived && s.is_active !== false).length}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="border-amber-200 bg-amber-50/50">
              <CardContent className="p-2.5">
                <div className="flex items-center gap-2">
                  <PowerOff className="w-4 h-4 text-amber-600" />
                  <div>
                    <p className="text-xs font-medium text-amber-700">Inactive</p>
                    <p className="text-lg font-bold text-amber-700">{subcontractors.filter(s => !s.archived && s.is_active === false).length}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="border-indigo-200 bg-indigo-50/50">
              <CardContent className="p-2.5">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600" />
                  <div>
                    <p className="text-xs font-medium text-indigo-700">Total Installers</p>
                    <p className="text-lg font-bold text-indigo-700">{complianceMetrics.totalInstallers}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="border-emerald-200 bg-emerald-50/50">
              <CardContent className="p-2.5">
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-600" />
                  <div>
                    <p className="text-xs font-medium text-emerald-700">Valid</p>
                    <p className="text-lg font-bold text-emerald-700">{complianceMetrics.valid}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="border-amber-200 bg-amber-50/50">
              <CardContent className="p-2.5">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <div>
                    <p className="text-xs font-medium text-amber-700">Expiring</p>
                    <p className="text-lg font-bold text-amber-700">{complianceMetrics.expiring}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="border-red-200 bg-red-50/50">
              <CardContent className="p-2.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-red-600" />
                  <div>
                    <p className="text-xs font-medium text-red-700">Expired</p>
                    <p className="text-lg font-bold text-red-700">{complianceMetrics.expired}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="border-blue-200 bg-blue-50/50">
              <CardContent className="p-2.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <div>
                    <p className="text-xs font-medium text-blue-700">Compliance</p>
                    <p className="text-lg font-bold text-blue-700">{complianceMetrics.complianceRate}%</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="relative mb-2">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search subcontractors or installers..." className="pl-8 h-8 text-sm" />
          </div>
          <div className="mb-2">
            <Select value={tradeFilter} onValueChange={setTradeFilter}>
              <SelectTrigger className="h-8 text-xs">
                <Filter className="w-3 h-3 mr-1 text-muted-foreground" />
                <SelectValue placeholder="Filter by trade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Trades</SelectItem>
                {['Carpentry','Countertops','Electrical','Glass','HVAC','Labour','Multiple','Painting','Plumbing','Remediation','Tile'].map(t => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-1">
            {[
              ['active','Active', subcontractors.filter(s => !s.archived && s.is_active !== false).length],
              ['inactive','Inactive', subcontractors.filter(s => !s.archived && s.is_active === false).length],
              ['archived','Archived', subcontractors.filter(s => s.archived).length],
              ['all','All', subcontractors.length],
            ].map(([val, label, count]) => (
              <button
                key={val}
                onClick={() => setStatusFilter(val)}
                className={`flex-1 text-xs py-1 rounded font-medium transition-colors ${statusFilter === val ? 'bg-primary text-primary-foreground' : 'bg-muted/50 text-muted-foreground hover:bg-muted'}`}
              >
                {label} <span className="opacity-70">({count})</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex justify-center py-12"><div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12">
              <Building2 className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">{search ? 'No results' : 'No subcontractors yet'}</p>
            </div>
          ) : (
            <div className="space-y-0.5 py-2">
              {orderedList.map(s => {
                const isSelected = selected?.id === s.id;
                const tradeCls = TRADE_COLORS[s.trade] || TRADE_COLORS.General;
                const isParent = s._isExpanded !== undefined;
                
                return (
                  <div
                    key={s.id}
                    onClick={() => { setSelected(s); if (view !== 'list') setView('list'); }}
                    className={`group flex items-center gap-2 cursor-pointer transition-all ${
                      s._isChild 
                        ? 'pl-7 pr-3 py-1.5 bg-muted/20 border-l-2 border-l-muted/50 hover:bg-muted/40' 
                        : `px-3 py-2 ${isSelected ? 'bg-primary/10 border-l-2 border-l-primary' : 'hover:bg-muted/30 border-l-2 border-l-transparent'}`
                    } ${isSelected ? '' : ''}`}
                  >
                    {/* Tree connector for children */}
                    {s._isChild && (
                      <CornerDownRight className="w-3 h-3 text-muted-foreground/60 shrink-0 ml-1" />
                    )}
                    
                    {/* Expand/collapse toggle for parents */}
                    {isParent && (
                      <button
                        onClick={(e) => { e.stopPropagation(); toggleParent(s.id); }}
                        className="p-0.5 hover:bg-muted/50 rounded"
                      >
                        {s._isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                        )}
                      </button>
                    )}
                    
                    {/* Icon placeholder for alignment */}
                    {!isParent && !s._isChild && <div className="w-4 h-4" />}
                    
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className={`truncate ${s._isChild ? 'text-xs' : 'text-sm font-semibold'} ${s.archived || s.is_active === false ? 'text-muted-foreground' : ''}`}>{s.name}</p>
                        {s.archived && <span className="text-xs font-medium px-1.5 py-0 rounded-full bg-slate-100 text-slate-500 border border-slate-200">Archived</span>}
                        {!s.archived && s.is_active === false && <span className="text-xs font-medium px-1.5 py-0 rounded-full bg-amber-50 text-amber-600 border border-amber-200">Inactive</span>}
                        {s.onboarding_status === 'Onboarding' && (
                          <span className="text-xs font-medium px-1.5 py-0 rounded-full bg-blue-50 text-blue-700 border border-blue-200">Onboarding</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        {s.trade && <span className={`text-xs font-medium px-1.5 py-0 rounded border ${tradeCls}`}>{s.trade}</span>}
                        {s.compliance_status && <span className={`text-xs font-medium px-1.5 py-0 rounded border ${COMPLIANCE_STYLES[s.compliance_status] || COMPLIANCE_STYLES.Pending}`}>{s.compliance_status}</span>}
                        {s.region && <span className="text-xs text-muted-foreground">{s.region}</span>}
                      </div>
                      {s.installer_name && (
                        <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                          <span className="font-medium">Lead Tech:</span> {s.installer_name}{s.installer_trade ? ` · ${s.installer_trade}` : ''}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      {s.archived ? (
                        <button onClick={(e) => handleSetActive(e, s)} className="p-1 rounded text-muted-foreground hover:text-emerald-600 hover:bg-emerald-50 transition-colors" title="Restore">
                          <ArchiveRestore className="w-3.5 h-3.5" />
                        </button>
                      ) : s.is_active === false ? (
                        <>
                          <button onClick={(e) => handleSetActive(e, s)} className="p-1 rounded text-muted-foreground hover:text-emerald-600 hover:bg-emerald-50 transition-colors" title="Mark Active">
                            <ArchiveRestore className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={(e) => handleArchive(e, s)} className="p-1 rounded text-muted-foreground hover:text-orange-600 hover:bg-orange-50 transition-colors" title="Archive">
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <button onClick={(e) => handleSetInactive(e, s)} className="p-1 rounded text-muted-foreground hover:text-amber-600 hover:bg-amber-50 transition-colors" title="Mark Inactive">
                          <PowerOff className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button onClick={(e) => handleDelete(e, s)} className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors" title="Delete">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: detail panel or compliance tracker */}
      <div className="flex-1 overflow-y-auto bg-background">
        {view === 'compliance' ? (
          <div className="p-6">
            <h2 className="text-lg font-bold mb-1">Compliance Tracker</h2>
            <p className="text-sm text-muted-foreground mb-4">All subcontractor and installer credentials, WSIB, liability insurance, and HD badges — filtered by region.</p>
            <SubcontractorComplianceTracker
              subcontractors={subcontractors}
              onSelectProfile={(row) => {
                const subId = row.subcontractorId;
                if (!subId) return;
                const sub = subcontractors.find(s => s.id === subId);
                if (sub) {
                  setSelected(sub);
                  setView('list');
                }
              }}
            />
          </div>
        ) : view === 'invoices' ? (
          <div className="p-6">
            <h2 className="text-lg font-bold mb-1">Subcontractor Invoices</h2>
            <p className="text-sm text-muted-foreground mb-4">Review invoices uploaded by subcontractors and approve or reject them.</p>
            <SubcontractorInvoicesPanel />
          </div>
        ) : selected ? (
          <SubcontractorDetailPanel
            subcontractor={subcontractors.find(s => s.id === selected.id) || selected}
            onEdit={(s) => setFormDialog(s)}
            onClose={() => setSelected(null)}
            allSubcontractors={subcontractors}
            onSetActive={(s) => statusMutation.mutate({ id: s.id, data: { is_active: true, archived: false } })}
            onSetInactive={(s) => statusMutation.mutate({ id: s.id, data: { is_active: false, archived: false } })}
            onArchive={(s) => { if (window.confirm(`Archive "${s.name}"?`)) statusMutation.mutate({ id: s.id, data: { archived: true, is_active: false } }); }}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
            <Building2 className="w-16 h-16 opacity-20 mb-4" />
            <p className="text-sm font-medium">Select a subcontractor to view details</p>
            <p className="text-xs mt-1">Manage contacts, documents, and certifications</p>
          </div>
        )}
      </div>

      <BulkSubcontractorsUploadDialog
        open={bulkDialog}
        onClose={() => setBulkDialog(false)}
        onSave={(rows) => bulkMutation.mutate(rows)}
        isSaving={bulkMutation.isPending}
        allSubcontractors={subcontractors}
      />

      <SubcontractorFormDialog
        open={!!formDialog}
        onClose={() => setFormDialog(null)}
        onSave={handleSave}
        subcontractor={formDialog !== 'create' ? formDialog : null}
        isSaving={createMutation.isPending || updateMutation.isPending}
      />
    </div>
  );
}