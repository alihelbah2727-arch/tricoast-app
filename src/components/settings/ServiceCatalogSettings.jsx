import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { BookOpen, Plus, Pencil, Trash2, Search } from 'lucide-react';
import { toast } from 'sonner';

const EMPTY_FORM = {
  service_number: '',
  renovation_type: '',
  service_type: '',
  line_item: '',
  description: '',
  unit_price: 0,
  region: '',
  plumbing: 0,
  labour: 0,
  electrical: 0,
  hvac: 0,
};

export default function ServiceCatalogSettings() {
  const [filterServiceType, setFilterServiceType] = useState('all');
  const [filterRenovationType, setFilterRenovationType] = useState('all');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const queryClient = useQueryClient();

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ['serviceCatalog'],
    queryFn: () => base44.entities.ServiceCatalog.list('service_number', 500),
  });

  const serviceTypes = useMemo(() => ['all', ...[...new Set(catalog.map(c => c.service_type).filter(Boolean))].sort()], [catalog]);
  const renovationTypes = useMemo(() => ['all', ...[...new Set(catalog.map(c => c.renovation_type).filter(Boolean))].sort()], [catalog]);

  const filtered = useMemo(() => catalog.filter(c => {
    if (filterServiceType !== 'all' && c.service_type !== filterServiceType) return false;
    if (filterRenovationType !== 'all' && c.renovation_type !== filterRenovationType) return false;
    if (search && !c.line_item?.toLowerCase().includes(search.toLowerCase()) && !c.description?.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [catalog, filterServiceType, filterRenovationType, search]);

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.ServiceCatalog.create(data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['serviceCatalog'] }); closeForm(); toast.success('Item added'); },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.ServiceCatalog.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['serviceCatalog'] }); closeForm(); toast.success('Item updated'); },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.ServiceCatalog.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['serviceCatalog'] }); toast.success('Item removed'); },
  });

  const openCreate = () => { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); };
  const openEdit = (item) => {
    setEditing(item);
    setForm({
      service_number: item.service_number || '',
      renovation_type: item.renovation_type || '',
      service_type: item.service_type || '',
      line_item: item.line_item || '',
      description: item.description || '',
      unit_price: item.unit_price || 0,
      region: item.region || '',
      plumbing: item.plumbing || 0,
      labour: item.labour || 0,
      electrical: item.electrical || 0,
      hvac: item.hvac || 0,
    });
    setShowForm(true);
  };
  const closeForm = () => { setShowForm(false); setEditing(null); };

  const handleSubmit = () => {
    if (!form.line_item.trim()) return;
    const data = { ...form, service_number: form.service_number ? Number(form.service_number) : undefined, unit_price: Number(form.unit_price) || 0, plumbing: Number(form.plumbing) || 0, labour: Number(form.labour) || 0, electrical: Number(form.electrical) || 0, hvac: Number(form.hvac) || 0 };
    if (editing) {
      updateMutation.mutate({ id: editing.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  return (
    <Card className="p-6 mt-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Service Catalog</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Manage catalog items used in the Quote Builder.</p>
        </div>
        <Button size="sm" onClick={openCreate} className="gap-1.5">
          <Plus className="w-4 h-4" /> Add Item
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search line items..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9 h-9 text-sm" />
        </div>
        <Select value={filterServiceType} onValueChange={setFilterServiceType}>
          <SelectTrigger className="h-9 text-sm w-full sm:w-44">
            <SelectValue placeholder="Service Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Service Types</SelectItem>
            {serviceTypes.filter(t => t !== 'all').map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterRenovationType} onValueChange={setFilterRenovationType}>
          <SelectTrigger className="h-9 text-sm w-full sm:w-44">
            <SelectValue placeholder="Renovation Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Reno Types</SelectItem>
            {renovationTypes.filter(t => t !== 'all').map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-6">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">
          <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-30" />
          No catalog items found
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="text-left py-2 pr-3 font-medium">#</th>
                <th className="text-left py-2 pr-3 font-medium">Line Item</th>
                <th className="text-left py-2 pr-3 font-medium">Service Type</th>
                <th className="text-left py-2 pr-3 font-medium">Reno Type</th>
                <th className="text-left py-2 pr-3 font-medium">Region</th>
                <th className="text-right py-2 pr-3 font-medium">Unit Price</th>
                <th className="text-right py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => (
                <tr key={item.id} className="border-b hover:bg-muted/30 transition-colors">
                  <td className="py-2 pr-3 text-muted-foreground">{item.service_number || '—'}</td>
                  <td className="py-2 pr-3 font-medium">{item.line_item}</td>
                  <td className="py-2 pr-3 text-muted-foreground">{item.service_type || '—'}</td>
                  <td className="py-2 pr-3 text-muted-foreground text-xs">{item.renovation_type || '—'}</td>
                  <td className="py-2 pr-3 text-muted-foreground text-xs">{item.region || '—'}</td>
                  <td className="py-2 pr-3 text-right">${(item.unit_price || 0).toFixed(2)}</td>
                  <td className="py-2 text-right">
                    <div className="flex gap-1 justify-end">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(item)}>
                        <Pencil className="w-3 h-3" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate(item.id)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground mt-2">{filtered.length} of {catalog.length} items</p>
        </div>
      )}

      {/* Add / Edit Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Catalog Item' : 'Add Catalog Item'}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Service #</Label>
              <Input type="number" value={form.service_number} onChange={e => setForm(p => ({ ...p, service_number: e.target.value }))} placeholder="e.g. 101" />
            </div>
            <div>
              <Label className="text-xs">Unit Price ($)</Label>
              <Input type="number" min="0" step="0.01" value={form.unit_price} onChange={e => setForm(p => ({ ...p, unit_price: e.target.value }))} />
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Line Item *</Label>
              <Input value={form.line_item} onChange={e => setForm(p => ({ ...p, line_item: e.target.value }))} placeholder="Line item name" />
            </div>
            <div>
              <Label className="text-xs">Service Type</Label>
              <Input value={form.service_type} onChange={e => setForm(p => ({ ...p, service_type: e.target.value }))} placeholder="e.g. Plumbing" />
            </div>
            <div>
              <Label className="text-xs">Renovation Type</Label>
              <Input value={form.renovation_type} onChange={e => setForm(p => ({ ...p, renovation_type: e.target.value }))} placeholder="e.g. 3PC Bathroom" />
            </div>
            <div>
              <Label className="text-xs">Region</Label>
              <Input value={form.region} onChange={e => setForm(p => ({ ...p, region: e.target.value }))} placeholder="e.g. Ontario" />
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Description</Label>
              <Input value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Description" />
            </div>
            <div>
              <Label className="text-xs">Labour Cost</Label>
              <Input type="number" min="0" step="0.01" value={form.labour} onChange={e => setForm(p => ({ ...p, labour: e.target.value }))} />
            </div>
            <div>
              <Label className="text-xs">Plumbing Cost</Label>
              <Input type="number" min="0" step="0.01" value={form.plumbing} onChange={e => setForm(p => ({ ...p, plumbing: e.target.value }))} />
            </div>
            <div>
              <Label className="text-xs">Electrical Cost</Label>
              <Input type="number" min="0" step="0.01" value={form.electrical} onChange={e => setForm(p => ({ ...p, electrical: e.target.value }))} />
            </div>
            <div>
              <Label className="text-xs">HVAC Cost</Label>
              <Input type="number" min="0" step="0.01" value={form.hvac} onChange={e => setForm(p => ({ ...p, hvac: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeForm}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={!form.line_item.trim() || createMutation.isPending || updateMutation.isPending}>
              {editing ? 'Save Changes' : 'Add Item'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}