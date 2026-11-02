import { fetchCompleteRecords } from '@/lib/kpiFetch';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { usePersonalMaterials } from '@/lib/usePersonalMaterials';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Plus, AlertCircle, ChevronDown, Check, Sparkles } from 'lucide-react';
import ConfirmDeleteDialog from '@/components/ui/ConfirmDeleteDialog';
import ETAChangeDialog from '@/components/materialorders/ETAChangeDialog';
import MaterialSearch from '@/components/quote/MaterialSearch';
import MaterialRow from '@/components/quote/MaterialRow';
import { useLanguage } from '@/lib/LanguageContext';


const isMaterialComplete = (item) =>
  item.material && item.material.trim() !== '' &&
  item.sku && item.sku.trim() !== '' &&
  item.unit_price > 0;

const blankRow = (is_optional = false) => ({
  _key: Date.now() + Math.random(), material: '', sku: '', store: '', quantity: 1,
  qty_unit: 'Each',
  unit_price: 0, material_allowance: 0, retail: 0, price_per_unit_sold: 0,
  total_allowance: 0, description: '', is_optional,
});

export default function MaterialLines({ materialItems, setMaterialItems, hidePrices, quoteId, readOnly = false, parentQuote = null }) {
  const { label } = useLanguage();
  const isSold = parentQuote && ['Sold', 'Sold Paid in Full'].includes(parentQuote.status);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [newMaterialName, setNewMaterialName] = useState('');
  const [addingFor, setAddingFor] = useState(null);

  const [expandedRows, setExpandedRows] = useState(new Set());
  const [etaChangeDialog, setEtaChangeDialog] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const renovationType = parentQuote?.renovation_type || '';
  const { data: materials = [] } = useQuery({
    queryKey: ['materials', renovationType],
    queryFn: () => base44.entities.Material.filter({ material_type: 'Finished' }),
  });

  const { data: stores = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => fetchCompleteRecords('StoreCatalog', {}, { sort: 'store_name', fields: ['id', 'created_date', 'store_number', 'store_name', 'district', 'address', 'status'] }),
  });

  // Materials this user added from this dropdown live in their own material
  // list, so their additions are never shown to, or editable by, anyone else.
  // Only the signed-in user's personal rows are loaded.
  const { personalMaterials, savePersonalMaterial } = usePersonalMaterials();

  const isTileInstallQuote = renovationType === 'Tile Install';
  const catalogMaterials = materials.filter(m => {
    if (m.material_type && m.material_type !== 'Finished') return false;
    if (isTileInstallQuote) return m.renovation_type === 'Tile Install';
    return !m.renovation_type || m.renovation_type !== 'Tile Install';
  });

  // General catalog first, then the user's own additions that aren't already
  // in the catalog (matched by name so a personal row never duplicates one).
  const catalogNames = new Set(catalogMaterials.map(m => (m.name || '').trim().toLowerCase()));
  const finishedMaterials = [
    ...catalogMaterials,
    ...personalMaterials.filter(m => !catalogNames.has((m.name || '').trim().toLowerCase())),
  ];

  const handleCreateMaterial = async () => {
    const name = newMaterialName.trim();
    if (!name) return;
    const created = await savePersonalMaterial({ name });
    if (addingFor !== null && created) updateRow(addingFor, 'material', name);
    setNewMaterialName('');
    setShowAddDialog(false);
    setAddingFor(null);
  };

  const addRow = () => setMaterialItems(prev => [...prev, blankRow(false)]);

  const makeRequired = (idx) => updateRow(idx, 'is_optional', false);

  const updateRow = (idx, field, value) => {
    setMaterialItems(prev => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], [field]: value };
      if (field === 'material') {
        const selectedMaterial = finishedMaterials.find(m => m.name === value);
        if (selectedMaterial) {
          updated[idx].sku = selectedMaterial.sku || '';
          updated[idx].store = selectedMaterial.store || '';
          updated[idx].description = selectedMaterial.description || '';
          if (typeof selectedMaterial.unit_price === 'number' && selectedMaterial.unit_price > 0) {
            updated[idx].unit_price = selectedMaterial.unit_price;
          }
        }
      }
      updated[idx].total_allowance = (updated[idx].quantity || 0) * (updated[idx].material_allowance || 0);
      const effectivePrice = (updated[idx].unit_price || 0) > 0 ? (updated[idx].unit_price || 0) : (updated[idx].material_allowance || 0);
      updated[idx].retail = (updated[idx].quantity || 0) * effectivePrice;
      return updated;
    });
  };

  const removeRow = (idx) => setMaterialItems(prev => prev.filter((_, i) => i !== idx));

  const toggleRow = (key) => setExpandedRows(prev => {
    const next = new Set(prev);
    next.has(key) ? next.delete(key) : next.add(key);
    return next;
  });

  const handleEtaChange = (idx, newEta) => {
    const item = materialItems[idx];
    const oldEta = item.eta;
    if (oldEta && oldEta !== newEta && newEta) {
      setEtaChangeDialog({ idx, oldEta, newEta, materialName: item.material || 'this material' });
    } else if (item.id && newEta && !oldEta) {
      setEtaChangeDialog({ idx, oldEta: null, newEta, materialName: item.material || 'this material' });
    } else {
      updateRow(idx, 'eta', newEta);
    }
  };

  const confirmEtaChange = async ({ reason }) => {
    if (!etaChangeDialog) return;
    const { idx, newEta, oldEta } = etaChangeDialog;
    const item = materialItems[idx];
    updateRow(idx, 'eta', newEta);
    updateRow(idx, 'eta_change_reason', reason);
    if (item.id) {
      await base44.entities.MaterialLineItem.update(item.id, { eta: newEta, eta_change_reason: reason, reason });
      if (!oldEta) {
        base44.functions.invoke('notifyETAChange', {
          data: { ...item, eta: newEta, eta_change_reason: reason, reason },
          old_data: { ...item, eta: '' },
        }).catch(() => {});
      }
    }
    setEtaChangeDialog(null);
  };

  const regularItems = materialItems.filter(m => !m.is_optional);
  const optionalItems = materialItems.filter(m => m.is_optional);
  const incompleteCount = regularItems.filter(m => !isMaterialComplete(m)).length;

  if (materialItems.length === 0) {
    if (readOnly) return <div className="text-sm text-muted-foreground py-4">{label('No material lines.')}</div>;
    return (
      <div className="text-center py-6 flex flex-wrap items-center justify-center gap-2">
        <Button variant="outline" onClick={addRow} className="gap-2">
          <Plus className="w-4 h-4" /> {label('Add Material Line')}
        </Button>
      </div>
    );
  }

  const gridCols = !hidePrices
    ? 'grid-cols-[2fr_1fr_48px_64px_72px_72px_72px_28px_28px]'
    : 'grid-cols-[2fr_1fr_48px_64px_72px_72px_28px_28px]';

  const renderRow = (item, idx) => {
    const rowKey = item._key || item.id || idx;
    return (
      <MaterialRow
        key={rowKey}
        item={item}
        idx={idx}
        rowKey={rowKey}
        isExpanded={expandedRows.has(rowKey)}
        hidePrices={hidePrices}
        readOnly={readOnly}
        isSold={isSold}
        isOptional={!!item.is_optional}
        finishedMaterials={finishedMaterials}
        stores={stores}
        onUpdate={updateRow}
        onRemove={removeRow}
        onToggle={toggleRow}
        onEtaChange={handleEtaChange}
        onAddNewMaterial={(i) => { setAddingFor(i); setShowAddDialog(true); }}
        onConfirmDelete={(i) => setConfirmDelete(i)}
        onMakeRequired={makeRequired}
      />
    );
  };

  return (
    <div>
      {incompleteCount > 0 && (
        <div className="flex items-center gap-2 mb-3 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-amber-700 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span><strong>{incompleteCount}</strong> material line{incompleteCount > 1 ? 's are' : ' is'} incomplete — requires material name, SKU, and unit price.</span>
        </div>
      )}

      {/* Required materials */}
      {regularItems.length > 0 && (
        <>
          <div className={`hidden lg:grid gap-x-2 text-xs font-medium text-muted-foreground uppercase tracking-wide px-2 pb-1 border-b ${gridCols}`}>
            <span>Material</span>
            <span>SKU</span>
            <span className="text-center">Qty</span>
            <span className="text-center">Unit</span>
            <span className="text-right">Allowance</span>
            <span className="text-right">Unit $</span>
            {!hidePrices && <span className="text-right">Retail</span>}
            <span />
            <span />
          </div>
          <div className="divide-y divide-border/40">
            {regularItems.map((item, i) => renderRow(item, materialItems.indexOf(item)))}
          </div>
        </>
      )}

      {/* Optional materials — separate amber section */}
      {optionalItems.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center gap-2 mb-2 px-1">
            <Sparkles className="w-4 h-4 text-amber-600" />
            <h4 className="text-sm font-semibold text-amber-800">Optional Items</h4>
            <span className="text-xs text-amber-600/80">— not included in the quote total or purchasing</span>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/30 overflow-hidden">
            <div className={`hidden lg:grid gap-x-2 text-xs font-medium text-amber-700/80 uppercase tracking-wide px-2 py-1.5 border-b border-amber-200 ${gridCols}`}>
              <span>Material</span>
              <span>SKU</span>
              <span className="text-center">Qty</span>
              <span className="text-center">Unit</span>
              {!hidePrices && <span className="text-right">Allowance</span>}
              {!hidePrices && <span className="text-right">Unit $</span>}
              {!hidePrices && <span className="text-right">Retail</span>}
              <span />
              <span />
            </div>
            <div className="divide-y divide-amber-200/50">
              {optionalItems.map((item) => renderRow(item, materialItems.indexOf(item)))}
            </div>
          </div>
        </div>
      )}

      {!readOnly && (
        <div className="mt-4 flex items-center gap-3 flex-wrap">
          {!isSold && (
            <Button variant="outline" size="sm" onClick={addRow} className="gap-2">
              <Plus className="w-4 h-4" /> {label('Add Material Line')}
            </Button>
          )}
        </div>
      )}

      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{label('Add New Material')}</DialogTitle></DialogHeader>
          <Input
            placeholder="Material name"
            value={newMaterialName}
            onChange={e => setNewMaterialName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleCreateMaterial()}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddDialog(false)}>{label('Cancel')}</Button>
            <Button onClick={handleCreateMaterial} disabled={!newMaterialName.trim()}>Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={confirmDelete !== null}
        onConfirm={() => { removeRow(confirmDelete); setConfirmDelete(null); }}
        onCancel={() => setConfirmDelete(null)}
        itemName="this material line"
      />

      {etaChangeDialog && (
        <ETAChangeDialog
          open={!!etaChangeDialog}
          onOpenChange={(v) => { if (!v) setEtaChangeDialog(null); }}
          oldEta={etaChangeDialog.oldEta}
          newEta={etaChangeDialog.newEta}
          materialName={etaChangeDialog.materialName}
          onConfirm={confirmEtaChange}
        />
      )}

    </div>
  );
}