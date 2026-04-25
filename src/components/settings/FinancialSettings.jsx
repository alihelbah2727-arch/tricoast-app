import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Trash2, Save, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export default function FinancialSettings() {
  const queryClient = useQueryClient();
  const [condoFee, setCondoFee] = useState(10);
  const [slabs, setSlabs] = useState([]);
  const [saving, setSaving] = useState(false);

  const { data: existingSlabs = [], isLoading: loadingSlabs } = useQuery({
    queryKey: ['commissionSlabs'],
    queryFn: () => base44.entities.CommissionSlab.list('sort_order', 100),
  });

  const { data: condoSettings = [] } = useQuery({
    queryKey: ['appSettings', 'condo_fee'],
    queryFn: () => base44.entities.AppSettings.filter({ key: 'default_condo_fee_pct' }),
  });

  useEffect(() => {
    if (existingSlabs.length > 0) {
      setSlabs(existingSlabs.map(s => ({ ...s })));
    } else if (!loadingSlabs) {
      // Seed with the default slabs from the image
      setSlabs([
        { min_total: 0, max_total: 1100000, rate: 9, sort_order: 1 },
        { min_total: 1100001, max_total: 1500000, rate: 10, sort_order: 2 },
        { min_total: 1500001, max_total: 2000000, rate: 10.5, sort_order: 3 },
        { min_total: 2000001, max_total: 100000000000000, rate: 11, sort_order: 4 },
      ]);
    }
  }, [existingSlabs, loadingSlabs]);

  useEffect(() => {
    if (condoSettings.length > 0) {
      setCondoFee(parseFloat(condoSettings[0].value) || 10);
    }
  }, [condoSettings]);

  const addSlab = () => {
    setSlabs(prev => [...prev, { min_total: 0, max_total: 0, rate: 0, sort_order: prev.length + 1 }]);
  };

  const updateSlab = (index, field, value) => {
    setSlabs(prev => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: parseFloat(value) || 0 };
      return next;
    });
  };

  const removeSlab = (index) => {
    setSlabs(prev => prev.filter((_, i) => i !== index));
  };

  const save = async () => {
    setSaving(true);
    try {
      // Save condo fee setting
      if (condoSettings.length > 0) {
        await base44.entities.AppSettings.update(condoSettings[0].id, { value: condoFee.toString() });
      } else {
        await base44.entities.AppSettings.create({ key: 'default_condo_fee_pct', value: condoFee.toString() });
      }

      // Delete all existing slabs then recreate
      for (const s of existingSlabs) {
        await base44.entities.CommissionSlab.delete(s.id);
      }
      for (let i = 0; i < slabs.length; i++) {
        const { id, created_date, updated_date, created_by, ...data } = slabs[i];
        await base44.entities.CommissionSlab.create({ ...data, sort_order: i + 1 });
      }

      queryClient.invalidateQueries({ queryKey: ['commissionSlabs'] });
      queryClient.invalidateQueries({ queryKey: ['appSettings', 'condo_fee'] });
      toast.success('Financial settings saved');
    } catch (e) {
      toast.error('Failed to save: ' + e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-6 mt-6">
      <h2 className="text-sm font-semibold text-foreground mb-1">Financial Settings</h2>
      <p className="text-xs text-muted-foreground mb-6">Configure default condo fee and commission slabs used in all quotes.</p>

      {/* Condo Fee */}
      <div className="mb-6">
        <label className="text-xs font-medium text-muted-foreground block mb-2">Default Condo Fee (%)</label>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min="0"
            max="100"
            step="0.5"
            value={condoFee}
            onChange={e => setCondoFee(parseFloat(e.target.value) || 0)}
            className="w-28"
          />
          <span className="text-sm text-muted-foreground">% applied on service + material total</span>
        </div>
      </div>

      {/* Commission Slabs */}
      <div className="mb-4">
        <label className="text-xs font-medium text-muted-foreground block mb-3">Commission Slabs</label>

        {/* Header */}
        <div className="grid grid-cols-[1fr_1fr_80px_36px] gap-3 px-3 mb-2">
          <span className="text-xs font-semibold text-muted-foreground">Min ($)</span>
          <span className="text-xs font-semibold text-muted-foreground">Max ($)</span>
          <span className="text-xs font-semibold text-muted-foreground">Rate (%)</span>
          <span />
        </div>

        {loadingSlabs ? (
          <div className="flex justify-center py-6">
            <div className="w-5 h-5 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : (
          <div className="space-y-2">
            {slabs.map((slab, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_80px_36px] gap-3 items-center p-3 bg-muted/40 rounded-lg border border-border/50">
                <Input
                  type="number"
                  min="0"
                  value={slab.min_total}
                  onChange={e => updateSlab(i, 'min_total', e.target.value)}
                  className="h-8 text-sm"
                />
                <Input
                  type="number"
                  min="0"
                  value={slab.max_total}
                  onChange={e => updateSlab(i, 'max_total', e.target.value)}
                  className="h-8 text-sm"
                />
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={slab.rate}
                  onChange={e => updateSlab(i, 'rate', e.target.value)}
                  className="h-8 text-sm"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => removeSlab(i)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
          </div>
        )}

        <Button variant="outline" size="sm" onClick={addSlab} className="gap-2 mt-3">
          <Plus className="w-4 h-4" /> Add Slab
        </Button>
      </div>

      <Button onClick={save} disabled={saving} className="gap-2 w-full mt-2">
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
        {saving ? 'Saving...' : 'Save Financial Settings'}
      </Button>
    </Card>
  );
}