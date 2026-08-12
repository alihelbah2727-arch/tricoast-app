import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Plus, Pencil, Trash2, Store, Search } from 'lucide-react';
import { toast } from 'sonner';

const EMPTY_FORM = { store_number: '', store_name: '', district: '' };

export default function StoreCatalogSettings() {
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const queryClient = useQueryClient();

  const { data: stores = [], isLoading } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 500),
  });

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.StoreCatalog.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['storeCatalog'] });
      closeForm();
      toast.success('Store added');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.StoreCatalog.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['storeCatalog'] });
      closeForm();
      toast.success('Store updated');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.StoreCatalog.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['storeCatalog'] });
      toast.success('Store deleted');
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (store) => {
    setEditing(store);
    setForm({ store_number: store.store_number, store_name: store.store_name, district: store.district || '' });
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
  };

  const handleSubmit = () => {
    if (!form.store_number.trim() || !form.store_name.trim()) return;
    if (editing) {
      updateMutation.mutate({ id: editing.id, data: form });
    } else {
      createMutation.mutate(form);
    }
  };

  const filtered = stores.filter(s =>
    !search ||
    s.store_number?.toLowerCase().includes(search.toLowerCase()) ||
    s.store_name?.toLowerCase().includes(search.toLowerCase()) ||
    s.district?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between mb-1">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Store Catalog</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Manage store locations used across leads and quotes.</p>
        </div>
        <Button size="sm" className="gap-1.5" onClick={openCreate}>
          <Plus className="w-4 h-4" /> Add Store
        </Button>
      </div>

      {/* Search */}
      <div className="relative mt-4 mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search by number, name or district..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-muted-foreground">
          <Store className="w-10 h-10 mb-3 opacity-30" />
          <p className="text-sm">{search ? 'No stores match your search.' : 'No stores yet. Click "Add Store" to get started.'}</p>
        </div>
      ) : (
        <div className="border rounded-lg overflow-hidden">
          {/* Header */}
          <div className="grid grid-cols-12 gap-2 px-4 py-2 bg-muted/50 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            <div className="col-span-2">Store #</div>
            <div className="col-span-5">Store Name</div>
            <div className="col-span-3">District</div>
            <div className="col-span-2 text-right">Actions</div>
          </div>
          {/* Rows */}
          <div className="divide-y">
            {filtered.map(store => (
              <div key={store.id} className="grid grid-cols-12 gap-2 px-4 py-3 items-center hover:bg-muted/30 transition-colors">
                <div className="col-span-2 text-sm font-mono font-medium text-primary">{store.store_number}</div>
                <div className="col-span-5 text-sm font-medium">{store.store_name}</div>
                <div className="col-span-3 text-sm text-muted-foreground">{store.district || '—'}</div>
                <div className="col-span-2 flex justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => openEdit(store)}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => deleteMutation.mutate(store.id)}
                    disabled={deleteMutation.isPending}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Count */}
      {stores.length > 0 && (
        <p className="text-xs text-muted-foreground mt-3 text-right">{filtered.length} of {stores.length} stores</p>
      )}

      {/* Create / Edit Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Store className="w-5 h-5 text-primary" />
              {editing ? 'Edit Store' : 'Add Store'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Store Number *</Label>
              <Input
                value={form.store_number}
                onChange={e => setForm(p => ({ ...p, store_number: e.target.value }))}
                placeholder="e.g. 7003"
              />
            </div>
            <div>
              <Label>Store Name *</Label>
              <Input
                value={form.store_name}
                onChange={e => setForm(p => ({ ...p, store_name: e.target.value }))}
                placeholder="e.g. Home Depot Toronto North"
              />
            </div>
            <div>
              <Label>District</Label>
              <Input
                value={form.district}
                onChange={e => setForm(p => ({ ...p, district: e.target.value }))}
                placeholder="e.g. GTA North"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeForm}>Cancel</Button>
            <Button
              onClick={handleSubmit}
              disabled={!form.store_number.trim() || !form.store_name.trim() || createMutation.isPending || updateMutation.isPending}
            >
              {editing ? 'Save Changes' : 'Add Store'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}