import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2 } from 'lucide-react';
import ApprovalPill from '@/components/ApprovalPill';
import { CONSTRUCTION_ORDER } from '@/lib/quoteUtils';


export default function ServiceLines({ serviceItems, setServiceItems, renovationType, region, isSalesRep, isPOOrderer, hidePrices, salesRepPriceAdjustment = 0 }) {
  const { data: catalog = [] } = useQuery({
    queryKey: ['sharepointServices'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getSharePointServices', {});
      return (res.data.items || []).map(item => ({
        id: item.id,
        service_type: item.Title,
        line_item: item.Lineitem,
        renovation_type: item.Renovationtype,
        region: item.Region,
        service_number: item.ServiceNumber,
        unit_price: item.UnitPrice || 0,
        description: item.Description || '',
        labour_description: item.LaborDescription || '',
        plumbing_description: item.PlumbingDescription || '',
        electrical_description: item.ElectricalDescription || '',
        hvac_description: item.HVACDescription || '',
        plumbing: item.Plumbing || 0,
        labour: item.Labour || 0,
        electrical: item.Electrical || 0,
        hvac: item.HVAC || 0,
      }));
    },
    staleTime: 5 * 60 * 1000, // cache for 5 minutes
  });

  const addRow = () => {
    setServiceItems(prev => [...prev, {
      _key: Date.now(),
      category: '',
      service_type: '',
      line_item_name: '',
      description: '',
      labour_description: '',
      plumbing_description: '',
      electrical_description: '',
      hvac_description: '',
      quantity: 1,
      unit_price: 0,
      total_price: 0,
      is_custom: false,
      approval_status: 'N/A',
      sort_order: 0,
      quote_id: '',
      scope_labour_prices: { Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0 },
    }]);
  };

  // Get unique service_type values from catalog filtered by renovation/region, ordered by CONSTRUCTION_ORDER
  const availableServiceTypes = [...new Set([
    ...catalog
      .filter(c => {
        const matchRenovation = !c.renovation_type || c.renovation_type === 'All' || !renovationType || c.renovation_type === renovationType;
        const matchRegion = !c.region || !region || c.region === 'All' || c.region === region;
        return matchRenovation && matchRegion && c.service_type;
      })
      .map(c => c.service_type),
    'Custom'
  ])].sort((a, b) => {
    const aIdx = CONSTRUCTION_ORDER.indexOf(a);
    const bIdx = CONSTRUCTION_ORDER.indexOf(b);
    return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
  });

  const updateRow = (idx, field, value) => {
    setServiceItems(prev => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], [field]: value };

      // When service_type changes — reset line item
      if (field === 'service_type') {
        updated[idx].line_item_name = '';
        updated[idx].description = '';
        updated[idx].unit_price = 0;
        updated[idx].total_price = 0;
        updated[idx].category = '';
        updated[idx].is_custom = value === 'Custom';
        updated[idx].approval_status = value === 'Custom' ? 'Pending' : 'N/A';
        updated[idx].sort_order = CONSTRUCTION_ORDER.indexOf(value) + 1;
      }

      // When category changes manually (kept for custom items)
      if (field === 'category') {
        updated[idx].line_item_name = '';
        updated[idx].description = '';
        updated[idx].unit_price = 0;
        updated[idx].total_price = 0;
        updated[idx].is_custom = value === 'Custom';
        updated[idx].approval_status = value === 'Custom' ? 'Pending' : 'N/A';
        updated[idx].sort_order = CONSTRUCTION_ORDER.indexOf(value) + 1;
      }

      // When line item selected from catalog — auto-set category + description + price
      if (field === 'line_item_name') {
        const catalogItem = catalog.find(c => {
          const matchItem = c.line_item === value || c.name === value;
          const matchServiceType = !updated[idx].service_type || c.service_type === updated[idx].service_type;
          const matchRenovation = !c.renovation_type || c.renovation_type === 'All' || !renovationType || c.renovation_type === renovationType;
          const matchRegion = !c.region || !region || c.region === 'All' || c.region === region;
          return matchItem && matchServiceType && matchRenovation && matchRegion;
        });
        if (catalogItem) {
          const autoServiceType = catalogItem.service_type || updated[idx].service_type;
          const autoCategory = catalogItem.service_type || catalogItem.title || updated[idx].category;
          updated[idx].service_type = autoServiceType;
          updated[idx].category = autoCategory;
          updated[idx].is_custom = false;
          updated[idx].approval_status = 'N/A';
          updated[idx].sort_order = CONSTRUCTION_ORDER.indexOf(autoCategory) + 1;
          updated[idx].description = catalogItem.description || '';
          updated[idx].labour_description = catalogItem.labour_description || '';
          updated[idx].plumbing_description = catalogItem.plumbing_description || '';
          updated[idx].electrical_description = catalogItem.electrical_description || '';
          updated[idx].hvac_description = catalogItem.hvac_description || '';
          if (updated[idx].approval_status !== 'Approved') {
            const basePrice = catalogItem.unit_price ?? catalogItem.default_unit_price ?? 0;
            updated[idx].unit_price = basePrice * (1 + salesRepPriceAdjustment / 100);
          }
          // Populate scope_labour_prices from catalog
          updated[idx].scope_labour_prices = {
            Labour: catalogItem.labour || 0,
            Plumbing: catalogItem.plumbing || 0,
            Electrical: catalogItem.electrical || 0,
            HVAC: catalogItem.hvac || 0,
          };
        }
        updated[idx].total_price = (updated[idx].quantity || 0) * (updated[idx].unit_price || 0);
      }

      // Recalculate total for qty/price changes
      if (['quantity', 'unit_price'].includes(field)) {
        updated[idx].total_price = (updated[idx].quantity || 0) * (updated[idx].unit_price || 0);
      }

      return updated;
    });
  };

  const removeRow = (idx) => {
    setServiceItems(prev => prev.filter((_, i) => i !== idx));
  };

  const getFilteredCatalog = (serviceType) => {
    return catalog.filter(c => {
      const matchServiceType = c.service_type === serviceType;
      const matchRenovation = !c.renovation_type || c.renovation_type === 'All' || !renovationType || c.renovation_type === renovationType;
      const matchRegion = !c.region || !region || c.region === 'All' || c.region === region;
      return matchServiceType && matchRenovation && matchRegion;
    });
  };



  if (serviceItems.length === 0) {
    return (
      <div className="text-center py-6">
        <Button variant="outline" onClick={addRow} className="gap-2">
          <Plus className="w-4 h-4" /> Add Service Line
        </Button>
      </div>
    );
  }

  return (
    <div>
      <div className="space-y-3">
        {serviceItems.map((item, idx) => (
          <div key={item._key || item.id || idx} className="bg-muted/30 rounded-xl p-4 border border-border/50">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Service</label>
                {item.is_custom ? (
                  <div className="h-9 flex items-center px-3 rounded-md border border-input bg-muted/40 text-sm text-muted-foreground">Custom</div>
                ) : (
                  <Select value={item.service_type || ''} onValueChange={v => updateRow(idx, 'service_type', v)}>
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue placeholder="Service" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableServiceTypes.map(st => (
                        <SelectItem key={st} value={st}>{st}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div className="lg:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Line Item</label>
                {item.is_custom ? (
                  <textarea
                    className="w-full h-16 px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-none"
                    value={item.line_item_name}
                    onChange={e => updateRow(idx, 'line_item_name', e.target.value)}
                    placeholder="Custom service name"
                  />
                ) : (
                  <Select
                    value={item.line_item_name}
                    onValueChange={v => updateRow(idx, 'line_item_name', v)}
                    disabled={!item.service_type}
                  >
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue placeholder={item.service_type ? "Select line item" : "Select service first"} />
                    </SelectTrigger>
                    <SelectContent>
                      {getFilteredCatalog(item.service_type).map(c => (
                        <SelectItem key={c.id} value={c.line_item || c.name}>
                          {c.line_item || c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Qty</label>
                <Input
                  type="number"
                  min="1"
                  className="h-9 text-sm"
                  value={item.quantity}
                  onChange={e => updateRow(idx, 'quantity', parseInt(e.target.value) || 1)}
                />
              </div>

              {!hidePrices && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Unit Price</label>
                  {item.is_custom ? (
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      className="h-9 text-sm"
                      value={item.unit_price || 0}
                      onChange={e => updateRow(idx, 'unit_price', parseFloat(e.target.value) || 0)}
                    />
                  ) : (
                    <div className="h-9 flex items-center text-sm font-semibold">
                      ${(item.unit_price || 0).toFixed(2)}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-end gap-2">
                <div className="flex-1">
                  {!hidePrices && (
                    <>
                      <label className="text-xs text-muted-foreground mb-1 block">Total</label>
                      <div className="h-9 flex items-center text-sm font-semibold">
                        ${(item.total_price || 0).toFixed(2)}
                      </div>
                    </>
                  )}
                </div>
                <Button variant="ghost" size="icon" className="h-9 w-9 text-destructive hover:text-destructive" onClick={() => removeRow(idx)}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Description</label>
                <textarea
                  className="w-full h-16 px-3 py-2 rounded-md border border-input bg-transparent text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-none"
                  value={item.description}
                  onChange={e => updateRow(idx, 'description', e.target.value)}
                  placeholder="Description"
                />
              </div>
              {item.is_custom && (
                <div className="flex items-end">
                  <ApprovalPill status={item.approval_status} />
                </div>
              )}
            </div>

            {!isSalesRep && !isPOOrderer && (
              <div className="mt-3 pt-3 border-t border-border/30">
                <label className="text-xs text-muted-foreground mb-2 block font-semibold">Scope Prices</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {['Labour', 'Plumbing', 'Electrical', 'HVAC'].map(scope => (
                    <div key={scope}>
                      <label className="text-xs text-muted-foreground mb-1 block">{scope}</label>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        className="h-9 text-sm"
                        value={item.scope_labour_prices?.[scope] || 0}
                        onChange={e => {
                          const newPrices = { ...item.scope_labour_prices, [scope]: parseFloat(e.target.value) || 0 };
                          const totalUnitPrice = Object.values(newPrices).reduce((sum, p) => sum + p, 0);
                          setServiceItems(prev => {
                            const updated = [...prev];
                            updated[idx] = { ...updated[idx], scope_labour_prices: newPrices, unit_price: totalUnitPrice, total_price: totalUnitPrice * (updated[idx].quantity || 1) };
                            return updated;
                          });
                        }}
                        placeholder="0.00"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="mt-4 flex gap-2">
        <Button variant="outline" size="sm" onClick={addRow} className="gap-2">
          <Plus className="w-4 h-4" /> Add Service Line
        </Button>
        <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground" onClick={() => {
          setServiceItems(prev => [...prev, {
            _key: Date.now(),
            category: 'Custom',
            service_type: 'Custom',
            line_item_name: '',
            description: '',
            quantity: 1,
            unit_price: 0,
            total_price: 0,
            is_custom: true,
            approval_status: 'Pending',
            sort_order: 4,
            quote_id: '',
            scope_labour_prices: { Labour: 0, Plumbing: 0, Electrical: 0, HVAC: 0 },
          }]);
        }}>
          <Plus className="w-4 h-4" /> Add Custom Item
        </Button>
      </div>
    </div>
  );
}

ServiceLines.defaultProps = {
  serviceItems: [],
  setServiceItems: () => {},
  renovationType: '',
  region: '',
};