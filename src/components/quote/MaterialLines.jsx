import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Plus, Trash2 } from 'lucide-react';

export default function MaterialLines({ materialItems, setMaterialItems, hidePrices }) {
  const queryClient = useQueryClient();
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [newMaterialName, setNewMaterialName] = useState('');
  const [addingFor, setAddingFor] = useState(null); // idx of the row that triggered the add

  const { data: materials = [] } = useQuery({
    queryKey: ['materials'],
    queryFn: () => base44.entities.Material.list('name', 500),
  });

  // Only show Finished materials in the quote builder
  const finishedMaterials = materials.filter(m => !m.material_type || m.material_type === 'Finished');

  const handleCreateMaterial = async () => {
    if (!newMaterialName.trim()) return;
    const created = await base44.entities.Material.create({ name: newMaterialName.trim(), material_type: 'Finished' });
    queryClient.invalidateQueries({ queryKey: ['materials'] });
    if (addingFor !== null) {
      updateRow(addingFor, 'material', created.name);
    }
    setNewMaterialName('');
    setShowAddDialog(false);
    setAddingFor(null);
  };

  const addRow = () => {
    setMaterialItems(prev => [...prev, {
      _key: Date.now(),
      material: '',
      sku: '',
      store: '',
      quantity: 1,
      unit_price: 0,
      material_allowance: 0,
      retail: 0,
      price_per_unit_sold: 0,
      total_allowance: 0,
      description: '',
    }]);
  };

  const updateRow = (idx, field, value) => {
    setMaterialItems(prev => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], [field]: value };
      // When material is selected from dropdown, auto-fill sku, store, and description
      if (field === 'material') {
        const selectedMaterial = finishedMaterials.find(m => m.name === value);
        if (selectedMaterial) {
          updated[idx].sku = selectedMaterial.sku || '';
          updated[idx].store = selectedMaterial.store || '';
          updated[idx].description = selectedMaterial.description || '';
        }
      }
      // Recalculate total allowance and retail
      updated[idx].total_allowance = (updated[idx].quantity || 0) * (updated[idx].material_allowance || 0);
      updated[idx].retail = (updated[idx].quantity || 0) * (updated[idx].unit_price || 0);
      return updated;
    });
  };

  const removeRow = (idx) => {
    setMaterialItems(prev => prev.filter((_, i) => i !== idx));
  };

  if (materialItems.length === 0) {
    return (
      <div className="text-center py-6">
        <Button variant="outline" onClick={addRow} className="gap-2">
          <Plus className="w-4 h-4" /> Add Material Line
        </Button>
      </div>
    );
  }



  return (
    <div>
      <div className="space-y-3">
        {materialItems.map((item, idx) => (
          <div key={item._key || item.id || idx} className="bg-muted/30 rounded-xl p-4 border border-border/50">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="col-span-2 sm:col-span-1">
                <label className="text-xs text-muted-foreground mb-1 block">Material</label>
                <div className="flex gap-1">
                  <Select value={item.material} onValueChange={v => updateRow(idx, 'material', v)}>
                    <SelectTrigger className="h-9 text-sm flex-1">
                      <SelectValue placeholder="Select material" />
                    </SelectTrigger>
                    <SelectContent>
                      {finishedMaterials.map(m => (
                        <SelectItem key={m.id} value={m.name}>{m.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    title="Add new material"
                    onClick={() => { setAddingFor(idx); setShowAddDialog(true); }}
                  >
                    <Plus className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">SKU</label>
                <Input className="h-9 text-sm" value={item.sku} onChange={e => updateRow(idx, 'sku', e.target.value)} placeholder="SKU" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Store</label>
                <Input className="h-9 text-sm" value={item.store} onChange={e => updateRow(idx, 'store', e.target.value)} placeholder="Store" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Qty</label>
                <Input type="number" min="1" className="h-9 text-sm" value={item.quantity} onChange={e => updateRow(idx, 'quantity', parseInt(e.target.value) || 1)} />
              </div>
              {!hidePrices && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Unit Price</label>
                  <Input type="number" min="0" step="0.01" className="h-9 text-sm" value={item.unit_price} onChange={e => updateRow(idx, 'unit_price', parseFloat(e.target.value) || 0)} />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-3">
              {!hidePrices && (
                <>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Allowance</label>
                    <Input type="number" min="0" step="0.01" className="h-9 text-sm" value={item.material_allowance} onChange={e => updateRow(idx, 'material_allowance', parseFloat(e.target.value) || 0)} />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Retail</label>
                    <div className="h-9 flex items-center text-sm font-semibold">${(item.retail || 0).toFixed(2)}</div>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Price/Unit Sold</label>
                    <Input type="number" min="0" step="0.01" className="h-9 text-sm" value={item.price_per_unit_sold} onChange={e => updateRow(idx, 'price_per_unit_sold', parseFloat(e.target.value) || 0)} />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">Total Allow.</label>
                    <div className="h-9 flex items-center text-sm font-semibold">${(item.total_allowance || 0).toFixed(2)}</div>
                  </div>
                </>
              )}
              <div className="flex items-end">
                <Button variant="ghost" size="icon" className="h-9 w-9 text-destructive hover:text-destructive" onClick={() => removeRow(idx)}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>

            <div className="mt-3">
              <label className="text-xs text-muted-foreground mb-1 block">Description</label>
              <Input className="h-9 text-sm" value={item.description} onChange={e => updateRow(idx, 'description', e.target.value)} placeholder="Description" />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <Button variant="outline" size="sm" onClick={addRow} className="gap-2">
          <Plus className="w-4 h-4" /> Add Material Line
        </Button>
      </div>

      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add New Material</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="Material name"
            value={newMaterialName}
            onChange={e => setNewMaterialName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleCreateMaterial()}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddDialog(false)}>Cancel</Button>
            <Button onClick={handleCreateMaterial} disabled={!newMaterialName.trim()}>Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}