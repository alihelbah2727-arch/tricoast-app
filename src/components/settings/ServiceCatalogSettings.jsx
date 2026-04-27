import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { BookOpen, Search, Plus, Pencil, Trash2, Loader2, TrendingUp, TrendingDown, ChevronDown, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog as ConfirmDialog, DialogContent as ConfirmContent, DialogHeader as ConfirmHeader, DialogTitle as ConfirmTitle, DialogFooter as ConfirmFooter } from '@/components/ui/dialog';

const EMPTY_FORM = {
  Title: '', Lineitem: '', Renovationtype: '', Region: '', ServiceNumber: '',
  UnitPrice: 0, Description: '', LaborDescription: '', PlumbingDescription: '',
  ElectricalDescription: '', HVACDescription: '',
  Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0,
};

export default function ServiceCatalogSettings() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filterServiceType, setFilterServiceType] = useState('all');
  const [filterReno, setFilterReno] = useState('all');
  const [filterRegion, setFilterRegion] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkPct, setBulkPct] = useState('');
  const [bulkOp, setBulkOp] = useState('add');
  const [showBulkConfirm, setShowBulkConfirm] = useState(false);
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [collapsed, setCollapsed] = useState(true);

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ['sharepointServices'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getSharePointServices', {});
      return res.data.items || [];
    },
    staleTime: 0,
  });

  const serviceTypes = useMemo(() => [...new Set(catalog.map(c => c.Title).filter(Boolean))].sort(), [catalog]);
  const renoTypes = useMemo(() => [...new Set(catalog.map(c => c.Renovationtype).filter(Boolean))].sort(), [catalog]);
  const regions = useMemo(() => [...new Set(catalog.map(c => c.Region).filter(Boolean))].sort(), [catalog]);

  const filtered = useMemo(() => catalog.filter(c => {
    const matchType = filterServiceType === 'all' || c.Title === filterServiceType;
    const matchReno = filterReno === 'all' || c.Renovationtype === filterReno;
    const matchRegion = filterRegion === 'all' || c.Region === filterRegion;
    const matchSearch = !search ||
      (c.Lineitem || '').toLowerCase().includes(search.toLowerCase()) ||
      (c.Title || '').toLowerCase().includes(search.toLowerCase());
    return matchType && matchReno && matchRegion && matchSearch;
  }), [catalog, filterServiceType, filterReno, filterRegion, search]);

  const openAdd = () => { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); };

  const openEdit = (item) => {
    setEditing(item);
    setForm({
      Title: item.Title || '',
      Lineitem: item.Lineitem || '',
      Renovationtype: item.Renovationtype || '',
      Region: item.Region || '',
      ServiceNumber: item.ServiceNumber || '',
      UnitPrice: item.UnitPrice || 0,
      Description: item.Description || '',
      LaborDescription: item.LaborDescription || '',
      PlumbingDescription: item.PlumbingDescription || '',
      ElectricalDescription: item.ElectricalDescription || '',
      HVACDescription: item.HVACDescription || '',
      Labour: item.Labour || 0,
      Plumbing: item.Plumbing || 0,
      Electrical: item.Electrical || 0,
      HVAC: item.HVAC || 0,
    });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.Lineitem.trim()) { toast.error('Line item name is required'); return; }
    setSaving(true);
    try {
      if (editing) {
        await base44.functions.invoke('updateSharePointService', { itemId: editing.id, ...form });
        toast.success('Service updated');
      } else {
        await base44.functions.invoke('createSharePointService', form);
        toast.success('Service created');
      }
      queryClient.invalidateQueries({ queryKey: ['sharepointServices'] });
      setShowForm(false);
    } catch {
      toast.error('Failed to save service');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.Lineitem}"?`)) return;
    setDeletingId(item.id);
    try {
      await base44.functions.invoke('deleteSharePointService', { itemId: item.id });
      toast.success('Service deleted');
      queryClient.invalidateQueries({ queryKey: ['sharepointServices'] });
    } catch {
      toast.error('Failed to delete service');
    } finally {
      setDeletingId(null);
    }
  };

  const set = (field, value) => setForm(p => ({ ...p, [field]: value }));

  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map(item => item.id)));
    }
  };

  const handleBulkUpdate = async () => {
    setBulkUpdating(true);
    setShowBulkConfirm(false);
    try {
      const res = await base44.functions.invoke('bulkUpdateSharePointServices', {
        itemIds: [...selectedIds],
        percentage: parseFloat(bulkPct),
        operation: bulkOp,
      });
      if (res.data.success) {
        toast.success(`Updated ${res.data.updated} service${res.data.updated !== 1 ? 's' : ''}`);
        setSelectedIds(new Set());
        setBulkPct('');
        queryClient.invalidateQueries({ queryKey: ['sharepointServices'] });
      } else {
        toast.error(res.data.error || 'Bulk update failed');
      }
    } catch {
      toast.error('Bulk update failed');
    } finally {
      setBulkUpdating(false);
    }
  };

  return (
    <Card className="mt-6 overflow-hidden">
      {/* Collapsible Header */}
      <button
        onClick={() => setCollapsed(p => !p)}
        className="w-full flex items-center justify-between p-6 hover:bg-muted/30 transition-colors text-left"
      >
        <div className="flex items-center gap-3">
          <BookOpen className="w-4 h-4 text-primary" />
          <div>
            <h2 className="text-sm font-semibold text-foreground">SharePoint Service Catalog</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{catalog.length} items in catalog</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!collapsed && (
            <Button size="sm" onClick={e => { e.stopPropagation(); openAdd(); }} className="gap-1.5">
              <Plus className="w-4 h-4" /> Add Service
            </Button>
          )}
          {collapsed ? <ChevronRight className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {collapsed ? null : <div className="px-6 pb-6">

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search line items..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>
        <Select value={filterServiceType} onValueChange={setFilterServiceType}>
          <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Service Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Service Types</SelectItem>
            {serviceTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterReno} onValueChange={setFilterReno}>
          <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Renovation Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Renovation Types</SelectItem>
            {renoTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterRegion} onValueChange={setFilterRegion}>
          <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Region" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Regions</SelectItem>
            {regions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Bulk Update Bar */}
      <div className="flex flex-wrap items-center gap-3 mb-4 p-3 bg-muted/40 rounded-lg border border-border/50">
        <span className="text-xs font-medium text-muted-foreground shrink-0">Bulk Price Update:</span>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setBulkOp('add')}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${bulkOp === 'add' ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
          >
            <TrendingUp className="w-3 h-3" /> Increase
          </button>
          <button
            onClick={() => setBulkOp('subtract')}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${bulkOp === 'subtract' ? 'bg-red-100 text-red-700' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
          >
            <TrendingDown className="w-3 h-3" /> Decrease
          </button>
        </div>
        <div className="flex items-center gap-1">
          <Input
            type="number"
            min="0.01"
            step="0.01"
            max="100"
            placeholder="% e.g. 5"
            value={bulkPct}
            onChange={e => setBulkPct(e.target.value)}
            className="h-8 w-24 text-sm"
          />
          <span className="text-xs text-muted-foreground">%</span>
        </div>
        <Button
          size="sm"
          disabled={!bulkPct || parseFloat(bulkPct) <= 0 || selectedIds.size === 0 || bulkUpdating}
          onClick={() => setShowBulkConfirm(true)}
          className="gap-1.5 h-8"
          variant={bulkOp === 'subtract' ? 'destructive' : 'default'}
        >
          {bulkUpdating ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
          Apply to {selectedIds.size > 0 ? selectedIds.size : 0} selected
        </Button>
        {selectedIds.size > 0 && (
          <button onClick={() => setSelectedIds(new Set())} className="text-xs text-muted-foreground underline">Clear selection</button>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">No catalog items found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="py-2 pr-2 w-8">
                  <input
                    type="checkbox"
                    className="rounded"
                    checked={filtered.length > 0 && selectedIds.size === filtered.length}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="text-left py-2 pr-3 font-medium">#</th>
                <th className="text-left py-2 pr-3 font-medium">Service Type</th>
                <th className="text-left py-2 pr-3 font-medium">Line Item</th>
                <th className="text-left py-2 pr-3 font-medium">Renovation Type</th>
                <th className="text-left py-2 pr-3 font-medium">Region</th>
                <th className="text-right py-2 pr-3 font-medium">Unit Price</th>
                <th className="text-right py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item, i) => (
                <tr key={item.id || i} className={`border-b last:border-0 hover:bg-muted/30 transition-colors ${selectedIds.has(item.id) ? 'bg-primary/5' : ''}`}>
                  <td className="py-2 pr-2">
                    <input
                      type="checkbox"
                      className="rounded"
                      checked={selectedIds.has(item.id)}
                      onChange={() => toggleSelect(item.id)}
                    />
                  </td>
                  <td className="py-2 pr-3 text-muted-foreground font-mono text-xs">{item.ServiceNumber || '—'}</td>
                  <td className="py-2 pr-3">
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-secondary/10 text-secondary">{item.Title || '—'}</span>
                  </td>
                  <td className="py-2 pr-3 font-medium max-w-[200px] truncate">{item.Lineitem}</td>
                  <td className="py-2 pr-3 text-muted-foreground text-xs">{item.Renovationtype || 'All'}</td>
                  <td className="py-2 pr-3 text-muted-foreground text-xs">{item.Region || 'All'}</td>
                  <td className="py-2 pr-3 text-right font-semibold">${(item.UnitPrice || 0).toFixed(2)}</td>
                  <td className="py-2 text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(item)}>
                        <Pencil className="w-3 h-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive hover:text-destructive"
                        onClick={() => handleDelete(item)}
                        disabled={deletingId === item.id}
                      >
                        {deletingId === item.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      </div>}

      {/* Bulk Confirm Dialog */}
      <ConfirmDialog open={showBulkConfirm} onOpenChange={setShowBulkConfirm}>
        <ConfirmContent className="max-w-sm">
          <ConfirmHeader>
            <ConfirmTitle>Confirm Bulk Price Update</ConfirmTitle>
          </ConfirmHeader>
          <p className="text-sm text-muted-foreground">
            This will <strong>{bulkOp === 'add' ? 'increase' : 'decrease'}</strong> all price fields
            (Unit Price, Labour, Plumbing, Electrical, HVAC) by <strong>{bulkPct}%</strong> for{' '}
            <strong>{selectedIds.size}</strong> selected service{selectedIds.size !== 1 ? 's' : ''}.
          </p>
          <p className="text-xs text-muted-foreground mt-1">This cannot be undone.</p>
          <ConfirmFooter>
            <Button variant="outline" onClick={() => setShowBulkConfirm(false)}>Cancel</Button>
            <Button variant={bulkOp === 'subtract' ? 'destructive' : 'default'} onClick={handleBulkUpdate}>
              Confirm
            </Button>
          </ConfirmFooter>
        </ConfirmContent>
      </ConfirmDialog>

      {/* Add / Edit Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Service Item' : 'Add Service Item'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Service Type</Label>
                <Input value={form.Title} onChange={e => set('Title', e.target.value)} placeholder="e.g. Plumbing" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Line Item *</Label>
                <Input value={form.Lineitem} onChange={e => set('Lineitem', e.target.value)} placeholder="e.g. Rough-in shower valve" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Renovation Type</Label>
                <Input value={form.Renovationtype} onChange={e => set('Renovationtype', e.target.value)} placeholder="e.g. 3PC Bathroom" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Region</Label>
                <Input value={form.Region} onChange={e => set('Region', e.target.value)} placeholder="e.g. Ontario" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Service Number</Label>
                <Input value={form.ServiceNumber} onChange={e => set('ServiceNumber', e.target.value)} placeholder="e.g. 101" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Unit Price ($)</Label>
                <Input type="number" min="0" step="0.01" value={form.UnitPrice} onChange={e => set('UnitPrice', parseFloat(e.target.value) || 0)} />
              </div>
              <div className="col-span-2">
                <Label className="text-xs text-muted-foreground mb-1 block">Description</Label>
                <Textarea value={form.Description} onChange={e => set('Description', e.target.value)} rows={2} />
              </div>
            </div>

            <div className="border-t pt-4">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Cost Components</p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Labour', field: 'Labour', desc: 'LaborDescription' },
                  { label: 'Plumbing', field: 'Plumbing', desc: 'PlumbingDescription' },
                  { label: 'Electrical', field: 'Electrical', desc: 'ElectricalDescription' },
                  { label: 'HVAC', field: 'HVAC', desc: 'HVACDescription' },
                ].map(({ label, field, desc }) => (
                  <React.Fragment key={field}>
                    <div>
                      <Label className="text-xs text-muted-foreground mb-1 block">{label} ($)</Label>
                      <Input type="number" min="0" step="0.01" value={form[field]} onChange={e => set(field, parseFloat(e.target.value) || 0)} />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground mb-1 block">{label} Description</Label>
                      <Input value={form[desc]} onChange={e => set(desc, e.target.value)} placeholder={`${label} work details`} />
                    </div>
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving || !form.Lineitem.trim()} className="gap-2">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Service'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}