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
import { BookOpen, Search, Plus, Pencil, Trash2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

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

  return (
    <Card className="p-6 mt-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <BookOpen className="w-4 h-4 text-primary" />
          <div>
            <h2 className="text-sm font-semibold text-foreground">SharePoint Service Catalog</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{catalog.length} items in catalog</p>
          </div>
        </div>
        <Button size="sm" onClick={openAdd} className="gap-1.5">
          <Plus className="w-4 h-4" /> Add Service
        </Button>
      </div>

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
                <tr key={item.id || i} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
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