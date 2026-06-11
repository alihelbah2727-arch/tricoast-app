import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Search, Pencil, Trash2, Phone, Mail, MapPin, HardHat, Upload, FileText, X, Loader2, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import ContractorProfilePanel from '@/components/contractors/ContractorProfilePanel';

const TRADES = ['General', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_COLORS = {
  General: 'bg-slate-100 text-slate-700',
  Plumbing: 'bg-blue-100 text-blue-700',
  Electrical: 'bg-yellow-100 text-yellow-700',
  HVAC: 'bg-emerald-100 text-emerald-700',
};

const EMPTY_FORM = { name: '', trade: 'General', email: '', phone: '', region: '', notes: '', documents: [] };

export default function ContractorsManagement() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === 'admin';
  const isScheduling = user?.role === 'scheduling';
  const canEdit = true; // all authenticated users can edit/delete

  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('All');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docLabel, setDocLabel] = useState('');
  const [profileContractor, setProfileContractor] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);

  const { data: contractors = [], isLoading } = useQuery({
    queryKey: ['contractors-mgmt'],
    queryFn: () => base44.entities.Contractor.list('-created_date', 500),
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
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map(c => c.id)));
    }
  };

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setForm({ name: c.name || '', trade: c.trade || 'General', email: c.email || '', phone: c.phone || '', region: c.region || '', notes: c.notes || '', documents: c.documents || [] });
    setDialogOpen(true);
  };

  const handleDocUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploadingDoc(true);
    const { file_url } = await base44.integrations.Core.UploadFile({ file });
    const newDoc = {
      name: file.name,
      label: docLabel || file.name,
      url: file_url,
      file_type: file.type,
      uploaded_date: new Date().toISOString(),
    };
    setForm(f => ({ ...f, documents: [...(f.documents || []), newDoc] }));
    setDocLabel('');
    setUploadingDoc(false);
    toast.success('Document uploaded');
  };

  const removeDoc = (idx) => {
    setForm(f => ({ ...f, documents: f.documents.filter((_, i) => i !== idx) }));
  };

  const handleSave = () => {
    if (!form.name.trim()) { toast.error('Name is required'); return; }
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: form });
    } else {
      createMutation.mutate(form);
    }
  };

  const filtered = contractors.filter(c => {
    const matchSearch = !search || c.name?.toLowerCase().includes(search.toLowerCase()) || c.email?.toLowerCase().includes(search.toLowerCase());
    const matchTrade = tradeFilter === 'All' || c.trade === tradeFilter;
    return matchSearch && matchTrade;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Contractors</h1>
          <p className="text-sm text-muted-foreground mt-1">{contractors.length} contractor{contractors.length !== 1 ? 's' : ''} on file</p>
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
          {['All', ...TRADES].map(t => (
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

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <HardHat className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No contractors found</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="px-4 py-3 w-10">
                    <input type="checkbox" className="rounded"
                      checked={filtered.length > 0 && selected.size === filtered.length}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Name</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Trade</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Email</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Phone</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Region</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Notes</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Docs</th>
                  {canEdit && <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <tr key={c.id} className={`border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer ${selected.has(c.id) ? 'bg-primary/5' : ''}`} onClick={() => setProfileContractor(c)}>
                    <td className="px-4 py-3" onClick={e => { e.stopPropagation(); toggleSelect(c.id); }}>
                      <input type="checkbox" className="rounded" checked={selected.has(c.id)} onChange={() => toggleSelect(c.id)} />
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-primary hover:underline">{c.name}</td>
                    <td className="px-4 py-3">
                      <Badge className={`text-xs ${TRADE_COLORS[c.trade] || TRADE_COLORS.General}`}>{c.trade || '—'}</Badge>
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
                    <td className="px-4 py-3 text-sm text-muted-foreground max-w-[200px] truncate" title={c.notes}>{c.notes || '—'}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      {c.documents?.length > 0 ? (
                        <span className="flex items-center gap-1 text-xs text-blue-600">
                          <FileText className="w-3.5 h-3.5" />{c.documents.length} doc{c.documents.length !== 1 ? 's' : ''}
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
      )}

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Contractor' : 'Add Contractor'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="text-sm font-medium mb-1.5 block">Name *</label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Company or contractor name" />
            </div>
            <div>
              <label className="text-sm font-medium mb-1.5 block">Trade</label>
              <Select value={form.trade} onValueChange={v => setForm(f => ({ ...f, trade: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TRADES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium mb-1.5 block">Email</label>
                <Input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="email@example.com" type="email" />
              </div>
              <div>
                <label className="text-sm font-medium mb-1.5 block">Phone</label>
                <Input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="555-555-5555" />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium mb-1.5 block">Region</label>
              <Input value={form.region} onChange={e => setForm(f => ({ ...f, region: e.target.value }))} placeholder="e.g. Ontario, BC" />
            </div>
            <div>
              <label className="text-sm font-medium mb-1.5 block">Notes</label>
              <Input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Additional notes" />
            </div>

            {/* Documents */}
            <div>
              <label className="text-sm font-medium mb-2 block flex items-center gap-1.5">
                <FileText className="w-4 h-4" /> Documents &amp; Certifications
              </label>

              {/* Existing documents */}
              {(form.documents || []).length > 0 && (
                <div className="space-y-2 mb-3">
                  {form.documents.map((doc, idx) => (
                    <div key={idx} className="flex items-center gap-2 p-2 rounded-lg border bg-muted/30 text-sm">
                      <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{doc.label || doc.name}</p>
                        {doc.uploaded_date && (
                          <p className="text-xs text-muted-foreground">
                            {format(new Date(doc.uploaded_date), 'MMM d, yyyy')}
                          </p>
                        )}
                      </div>
                      <a href={doc.url} target="_blank" rel="noreferrer" className="text-primary hover:text-primary/80 shrink-0" title="Open">
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button onClick={() => removeDoc(idx)} className="text-destructive hover:text-destructive/80 shrink-0">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Upload new */}
              <div className="flex gap-2">
                <Input
                  value={docLabel}
                  onChange={e => setDocLabel(e.target.value)}
                  placeholder="Label (e.g. Insurance, WSIB, Red Seal)"
                  className="flex-1 text-sm"
                />
                <label className={`flex items-center gap-1.5 px-3 py-2 rounded-md border text-sm cursor-pointer transition-colors ${uploadingDoc ? 'opacity-50 pointer-events-none' : 'hover:bg-muted/60'}`}>
                  {uploadingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  Upload
                  <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={handleDocUpload} />
                </label>
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={createMutation.isPending || updateMutation.isPending}>
              {editing ? 'Save Changes' : 'Add Contractor'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Contractor Profile Panel */}
      <ContractorProfilePanel
        contractor={profileContractor}
        open={!!profileContractor}
        onClose={() => setProfileContractor(null)}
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