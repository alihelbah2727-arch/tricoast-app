import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2 } from 'lucide-react';
import ApprovalPill from '@/components/ApprovalPill';
import { CATEGORY_ORDER } from '@/lib/quoteUtils';

const CATEGORIES = ['Plumbing', 'Electrical', 'HVAC', 'Custom'];

export default function ServiceLines({ serviceItems, setServiceItems, renovationType, region }) {
  const { data: catalog = [] } = useQuery({
    queryKey: ['serviceCatalog'],
    queryFn: () => base44.entities.ServiceCatalog.list('service_number', 500),
  });

  const addRow = () => {
    setServiceItems(prev => [...prev, {
      _key: Date.now(),
      category: '',
      line_item_name: '',
      description: '',
      quantity: 1,
      unit_price: 0,
      total_price: 0,
      is_custom: false,
      approval_status: 'N/A',
      sort_order: 0,
    }]);
  };

  const updateRow = (idx, field, value) => {
    setServiceItems(prev => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], [field]: value };

      // When category changes manually
      if (field === 'category') {
        updated[idx].line_item_name = '';
        updated[idx].description = '';
        updated[idx].unit_price = 0;
        updated[idx].total_price = 0;
        updated[idx].is_custom = value === 'Custom';
        updated[idx].approval_status = value === 'Custom' ? 'Pending' : 'N/A';
        updated[idx].sort_order = CATEGORY_ORDER[value] || 4;
      }

      // When line item selected from catalog — auto-set category + description + price
      if (field === 'line_item_name') {
        const catalogItem = catalog.find(c => {
          const matchItem = c.line_item === value || c.name === value;
          const matchRenovation = !c.renovation_type || c.renovation_type === 'All' || c.renovation_type === renovationType;
          const matchRegion = !c.region || !region || c.region === 'All' || c.region === region;
          return matchItem && matchRenovation && matchRegion;
        });
        if (catalogItem) {
          // Auto-assign category from catalog service_type
          const autoCategory = catalogItem.service_type || catalogItem.title || updated[idx].category;
          updated[idx].category = autoCategory;
          updated[idx].is_custom = autoCategory === 'Custom';
          updated[idx].approval_status = autoCategory === 'Custom' ? 'Pending' : 'N/A';
          updated[idx].sort_order = CATEGORY_ORDER[autoCategory] || 4;
          updated[idx].description = catalogItem.description || '';
          if (updated[idx].approval_status !== 'Approved') {
            updated[idx].unit_price = catalogItem.unit_price ?? catalogItem.default_unit_price ?? 0;
          }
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

  const getFilteredCatalog = (category) => {
    return catalog.filter(c => {
      const matchCategory = c.service_type === category || c.title === category;
      const matchRenovation = !c.renovation_type || c.renovation_type === 'All' || c.renovation_type === renovationType;
      const matchRegion = !c.region || !region || c.region === 'All' || c.region === region;
      return matchCategory && matchRenovation && matchRegion;
    });
  };

  // Derive available categories from catalog entries matching the current renovation type + region
  const availableCategories = renovationType
    ? [
        ...CATEGORIES.filter(cat => {
          if (cat === 'Custom') return true;
          return catalog.some(c => {
            const matchCategory = c.service_type === cat || c.title === cat;
            const matchRenovation = !c.renovation_type || c.renovation_type === 'All' || c.renovation_type === renovationType;
            const matchRegion = !c.region || !region || c.region === 'All' || c.region === region;
            return matchCategory && matchRenovation && matchRegion;
          });
        }),
      ]
    : CATEGORIES;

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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Category</label>
                <div className="h-9 flex items-center px-3 rounded-md border border-input bg-muted/40 text-sm font-medium text-foreground">
                  {item.category || <span className="text-muted-foreground">Auto</span>}
                </div>
              </div>

              <div className="lg:col-span-2">
                <label className="text-xs text-muted-foreground mb-1 block">Line Item</label>
                {item.category === 'Custom' ? (
                  <Input
                    className="h-9 text-sm"
                    value={item.line_item_name}
                    onChange={e => updateRow(idx, 'line_item_name', e.target.value)}
                    placeholder="Custom service name"
                  />
                ) : (
                  <Select value={item.line_item_name} onValueChange={v => updateRow(idx, 'line_item_name', v)}>
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue placeholder="Select service (category auto-sets)" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableCategories.filter(c => c !== 'Custom').map(cat => {
                        const catItems = getFilteredCatalog(cat);
                        if (!catItems.length) return null;
                        return (
                          <React.Fragment key={cat}>
                            <div className="px-2 py-1 text-xs font-semibold text-muted-foreground bg-muted/50">{cat}</div>
                            {catItems.map(c => (
                              <SelectItem key={c.id} value={c.line_item || c.name}>
                                {c.line_item || c.name}
                              </SelectItem>
                            ))}
                          </React.Fragment>
                        );
                      })}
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

              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Unit Price</label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  className="h-9 text-sm"
                  value={item.unit_price}
                  onChange={e => updateRow(idx, 'unit_price', parseFloat(e.target.value) || 0)}
                  readOnly={item.approval_status === 'Approved'}
                />
              </div>

              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="text-xs text-muted-foreground mb-1 block">Total</label>
                  <div className="h-9 flex items-center text-sm font-semibold">
                    ${(item.total_price || 0).toFixed(2)}
                  </div>
                </div>
                <Button variant="ghost" size="icon" className="h-9 w-9 text-destructive hover:text-destructive" onClick={() => removeRow(idx)}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Description</label>
                <Input
                  className="h-9 text-sm"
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
            line_item_name: '',
            description: '',
            quantity: 1,
            unit_price: 0,
            total_price: 0,
            is_custom: true,
            approval_status: 'Pending',
            sort_order: 4,
          }]);
        }}>
          <Plus className="w-4 h-4" /> Add Custom Item
        </Button>
      </div>
    </div>
  );
}