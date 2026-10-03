import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Plus, AlertCircle, ChevronDown, Check, PackagePlus, Sparkles } from 'lucide-react';
import ConfirmDeleteDialog from '@/components/ui/ConfirmDeleteDialog';
import ETAChangeDialog from '@/components/materialorders/ETAChangeDialog';
import MaterialSearch from '@/components/quote/MaterialSearch';
import MaterialRow from '@/components/quote/MaterialRow';
import MaterialAfsSidePanel from '@/components/quote/MaterialAfsSidePanel';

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
  const queryClient = useQueryClient();
  const isSold = parentQuote && ['Sold', 'Sold Paid in Full'].includes(parentQuote.status);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [newMaterialName, setNewMaterialName] = useState('');
  const [addingFor, setAddingFor] = useState(null);
  const [showAfsPanel, setShowAfsPanel] = useState(false);
  const [showOptionalCatalog, setShowOptionalCatalog] = useState(false);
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
    queryFn: () => base44.entities.StoreCatalog.list('store_name', 500),
  });

  const isTileInstallQuote = renovationType === 'Tile Install';
  const finishedMaterials = materials.filter(m => {
    if (m.material_type && m.material_type !== 'Finished') return false;
    if (isTileInstallQuote) return m.renovation_type === 'Tile Install';
    return !m.renovation_type || m.renovation_type !== 'Tile Install';
  });

  const handleCreateMaterial = async () => {
    if (!newMaterialName.trim()) return;
    const created = await base44.entities.Material.create({ name: newMaterialName.trim(), material_type: 'Finished' });
    queryClient.setQueryData(['materials'], (old = []) => [...old, created]);
    queryClient.invalidateQueries({ queryKey: ['materials'] });
    if (addingFor !== null) updateRow(addingFor, 'material', created.name);
    setNewMaterialName('');
    setShowAddDialog(false);
    setAddingFor(null);
  };

  const addRow = () => setMaterialItems(prev => [...prev, blankRow(false)]);

  const addOptionalRow = () => setMaterialItems(prev => [...prev, blankRow(true)]);

  const addOptionalFromCatalog = (catalogMaterial) => {
    setMaterialItems(prev => [...prev, {
      ...blankRow(true),
      material: catalogMaterial.name,
      sku: catalogMaterial.sku || '',
      store: catalogMaterial.store || '',
      description: catalogMaterial.description || '',
      unit_price: typeof catalogMaterial.unit_price === 'number' && catalogMaterial.unit_price > 0 ? catalogMaterial.unit_price : 0,
      _key: Date.now() + Math.random(),
    }]);
    setShowOptionalCatalog(false);
  };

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
    if (readOnly) return <div className="text-sm text-muted-foreground py-4">No material lines.</div>;
    return (
      <div className="text-center py-6 flex flex-wrap items-center justify-center gap-2">
        <Button variant="outline" onClick={addRow} className="gap-2">
          <Plus className="w-4 h-4" /> Add Material Line
        </Button>
        {!isSold && (
          <Button variant="outline" onClick={addOptionalRow} className="gap-2 border-amber-400 text-amber-700 hover:bg-amber-50">
            <Sparkles className="w-4 h-4" /> Add Optional Material
          </Button>
        )}
      </div>
    );
  }

  const gridCols = !hidePrices
    ? 'grid-cols-[2fr_1fr_48px_64px_72px_72px_72px_28px_28px]'
    : 'grid-cols-[2fr_1fr_48px_64px_28px_28px]';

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
            {!hidePrices && <span className="text-right">Allowance</span>}
            {!hidePrices && <span className="text-right">Unit $</span>}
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
            <>
              <Button variant="outline" size="sm" onClick={addRow} className="gap-2">
                <Plus className="w-4 h-4" /> Add Material Line
              </Button>
              <Button variant="outline" size="sm" onClick={addOptionalRow} className="gap-2 border-amber-400 text-amber-700 hover:bg-amber-50">
                <Sparkles className="w-4 h-4" /> Add Optional Material
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setShowOptionalCatalog(true)} className="gap-2 text-amber-700 hover:bg-amber-50">
                <PackagePlus className="w-4 h-4" /> Browse Catalog (Optional)
              </Button>
            </>
          )}
          {parentQuote && quoteId && quoteId !== 'new' && isSold && (
            <Button variant="outline" size="sm" onClick={() => setShowAfsPanel(true)} className="gap-2 border-amber-400 text-amber-700 hover:bg-amber-50">
              Material AFS/Add-on/Credits
            </Button>
          )}
        </div>
      )}

      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Add New Material</DialogTitle></DialogHeader>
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

      {/* Optional catalog gallery */}
      <Dialog open={showOptionalCatalog} onOpenChange={setShowOptionalCatalog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><PackagePlus className="w-4 h-4 text-amber-600" /> Add Optional Material from Catalog</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground -mt-2">Select a catalog item to add as an <strong>optional</strong> material line — it will be excluded from the quote total and purchasing until converted to required.</p>
          <div className="max-h-[55vh] overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {finishedMaterials.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => addOptionalFromCatalog(m)}
                  className="text-left p-3 rounded-lg border border-amber-200 bg-amber-50/40 hover:bg-amber-100/60 hover:border-amber-400 transition-colors"
                >
                  <div className="text-sm font-medium text-foreground truncate">{m.name}</div>
                  {m.sku && <div className="text-xs text-muted-foreground font-mono">{m.sku}</div>}
                  {typeof m.unit_price === 'number' && m.unit_price > 0 && (
                    <div className="text-xs text-amber-700 font-semibold mt-0.5">${m.unit_price.toFixed(2)}{m.store ? ` · ${m.store}` : ''}</div>
                  )}
                  {m.description && <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{m.description}</div>}
                </button>
              ))}
            </div>
            {finishedMaterials.length === 0 && (
              <div className="text-center py-8 text-sm text-muted-foreground">No catalog materials available.</div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowOptionalCatalog(false)}>Close</Button>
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

      <MaterialAfsSidePanel
        open={showAfsPanel}
        onClose={() => setShowAfsPanel(false)}
        quoteId={quoteId}
        parentQuote={parentQuote}
        sourceMaterialItems={materialItems}
      />
    </div>
  );
}