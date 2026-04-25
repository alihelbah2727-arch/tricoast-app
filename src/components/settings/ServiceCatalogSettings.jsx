import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { BookOpen, Search, Plus, Pencil, Trash2 } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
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
  plumbing_description: '',
  labour_description: '',
  electrical_description: '',
  hvac_description: '',
};

export default function ServiceCatalogSettings() {
  const [filterServiceType, setFilterServiceType] = useState('all');
  const [filterReno, setFilterReno] = useState('all');
  const [filterRegion, setFilterRegion] = useState('all');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const queryClient = useQueryClient();

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ['serviceCatalog'],
    queryFn: () => base44.entities.ServiceCatalog.list('service_number', 500),
  });

  const serviceTypes = useMemo(() => [...new Set(catalog.map(c => c.service_type).filter(Boolean))].sort(), [catalog]);
  const renoTypes = useMemo(() => [...new Set(catalog.map(c => c.renovation_type).filter(Boolean))].sort(), [catalog]);
  const regions = useMemo(() => [...new Set(catalog.map(c => c.region).filter(Boolean))].sort(), [catalog]);

  const filtered = useMemo(() => {
    return catalog.filter(c => {
      const matchType = filterServiceType === 'all' || c.service_type === filterServiceType;
      const matchReno = filterReno === 'all' || c.renovation_type === filterReno;
      const matchSearch = !search || c.line_item?.toLowerCase().includes(search.toLowerCase()) || c.description?.toLowerCase().includes(search.toLowerCase());
      const matchRegion = filterRegion === 'all' || c.region === filterRegion;
      return matchType && matchReno && matchSearch && matchRegion;
    });
  }, [catalog, filterServiceType, filterReno, filterRegion, search]);

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.ServiceCatalog.create(data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['serviceCatalog'] }); closeForm(); toast.success('Service item added'); },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.ServiceCatalog.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['serviceCatalog'] }); closeForm(); toast.success('Service item updated'); },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.ServiceCatalog.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['serviceCatalog'] }); toast.success('Service item deleted'); },
  });

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (item) => {
    setEditing(item);
    setForm({
      service_number: item.service_number || '',
      renovation_type: item.renovation_type || '',
      service_type: item.service_type || '',
      line_item: item.line_item || '',
      description: item.description || '',
      unit_price: item.unit_price ?? 0,
      region: item.region || '',
      plumbing: item.plumbing ?? 0,
      labour: item.labour ?? 0,
      electrical: item.electrical ?? 0,
      hvac: item.hvac ?? 0,
      plumbing_description: item.plumbing_description || '',
      labour_description: item.labour_description || '',
      electrical_description: item.electrical_description || '',
      hvac_description: item.hvac_description || '',
    });
    setShowForm(true);
  };

  const closeForm = () => { setShowForm(false); setEditing(null); };

  const handleSubmit = () => {
    if (!form.line_item.trim()) { toast.error('Line item name is required'); return; }
    const data = {
      ...form,
      unit_price: parseFloat(form.unit_price) || 0,
      plumbing: parseFloat(form.plumbing) || 0,
      labour: parseFloat(form.labour) || 0,
      electrical: parseFloat(form.electrical) || 0,
      hvac: parseFloat(form.hvac) || 0,
    };
    if (editing) {
      updateMutation.mutate({ id: editing.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const set = (field, value) => setForm(p => ({ ...p, [field]: value }));

  return (
    <Card className="p-6 mt-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <BookOpen className="w-4 h-4 text-primary" />
          <div>
            <h2 className="text-sm font-semibold text-foreground">Service Catalog</h2>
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
              {filtered.map(item => (
                <tr key={item.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                  <td className="py-2 pr-3 text-muted-foreground font-mono text-xs">{item.service_number || '—'}</td>
                  <td className="py-2 pr-3">
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-secondary/10 text-secondary">{item.service_type || '—'}</span>
                  </td>
                  <td className="py-2 pr-3 font-medium max-w-[200px] truncate">{item.line_item}</td>
                  <td className="py-2 pr-3 text-muted-foreground text-xs">{item.renovation_type || 'All'}</td>
                  <td className="py-2 pr-3 text-muted-foreground text-xs">{item.region || 'All'}</td>
                  <td className="py-2 pr-3 text-right font-semibold">{formatCurrency(item.unit_price)}</td>
                  <td className="py-2 text-right">
                    <div className="flex justify-end gap-1">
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
        </div>
      )}

      {/* Add / Edit Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Service Item' : 'Add Service Item'}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {/* Basic Info */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Service Number</Label>
                <Input value={form.service_number} onChange={e => set('service_number', e.target.value)} placeholder="e.g. 10.10.100" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Region</Label>
                <Input value={form.region} onChange={e => set('region', e.target.value)} placeholder="e.g. Ontario" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Renovation Type</Label>
                <Input value={form.renovation_type} onChange={e => set('renovation_type', e.target.value)} placeholder="e.g. 3PC Bathroom" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Service Type</Label>
                <Input value={form.service_type} onChange={e => set('service_type', e.target.value)} placeholder="e.g. Plumbing" />
              </div>
              <div className="col-span-2">
                <Label className="text-xs text-muted-foreground mb-1 block">Line Item *</Label>
                <Input value={form.line_item} onChange={e => set('line_item', e.target.value)} placeholder="Line item name shown on quote" />
              </div>
              <div className="col-span-2">
                <Label className="text-xs text-muted-foreground mb-1 block">Description</Label>
                <Textarea value={form.description} onChange={e => set('description', e.target.value)} placeholder="Detailed description" rows={2} />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Unit Price ($)</Label>
                <Input type="number" min="0" step="0.01" value={form.unit_price} onChange={e => set('unit_price', e.target.value)} />
              </div>
            </div>

            {/* Cost Components */}
            <div className="border-t pt-4">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Cost Components</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs text-muted-foreground mb-1 block">Plumbing ($)</Label>
                  <Input type="number" min="0" step="0.01" value={form.plumbing} onChange={e => set('plumbing', e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1 block">Plumbing Description</Label>
                  <Input value={form.plumbing_description} onChange={e => set('plumbing_description', e.target.value)} placeholder="Plumbing work details" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1 block">Labour ($)</Label>
                  <Input type="number" min="0" step="0.01" value={form.labour} onChange={e => set('labour', e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1 block">Labour Description</Label>
                  <Input value={form.labour_description} onChange={e => set('labour_description', e.target.value)} placeholder="Labour work details" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1 block">Electrical ($)</Label>
                  <Input type="number" min="0" step="0.01" value={form.electrical} onChange={e => set('electrical', e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1 block">Electrical Description</Label>
                  <Input value={form.electrical_description} onChange={e => set('electrical_description', e.target.value)} placeholder="Electrical work details" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1 block">HVAC ($)</Label>
                  <Input type="number" min="0" step="0.01" value={form.hvac} onChange={e => set('hvac', e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1 block">HVAC Description</Label>
                  <Input value={form.hvac_description} onChange={e => set('hvac_description', e.target.value)} placeholder="HVAC work details" />
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeForm}>Cancel</Button>
            <Button
              onClick={handleSubmit}
              disabled={!form.line_item.trim() || createMutation.isPending || updateMutation.isPending}
            >
              {editing ? 'Save Changes' : 'Add Service'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}