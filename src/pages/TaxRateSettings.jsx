import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Save, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';

const CANADIAN_REGIONS = [
  'Alberta',
  'British Columbia',
  'Manitoba',
  'New Brunswick',
  'Newfoundland and Labrador',
  'Northwest Territories',
  'Nova Scotia',
  'Nunavut',
  'Ontario',
  'Prince Edward Island',
  'Quebec',
  'Saskatchewan',
  'Yukon',
];

const DEFAULT_TAX_RATES = {
  'Alberta': 5,
  'British Columbia': 5,
  'Manitoba': 12,
  'New Brunswick': 15,
  'Newfoundland and Labrador': 15,
  'Northwest Territories': 5,
  'Nova Scotia': 15,
  'Nunavut': 5,
  'Ontario': 13,
  'Prince Edward Island': 15,
  'Quebec': 14.975,
  'Saskatchewan': 11,
  'Yukon': 5,
};

export default function TaxRateSettings() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [taxRates, setTaxRates] = useState(DEFAULT_TAX_RATES);
  const [saving, setSaving] = useState(false);

  const { data: settingsData } = useQuery({
    queryKey: ['appSettings', 'tax_rates'],
    queryFn: async () => {
      const results = await base44.entities.AppSettings.filter({ key: 'tax_rates' });
      return results.length > 0 ? results[0] : null;
    },
  });

  useEffect(() => {
    if (settingsData) {
      try {
        const parsed = JSON.parse(settingsData.value);
        setTaxRates({ ...DEFAULT_TAX_RATES, ...parsed });
      } catch {
        setTaxRates(DEFAULT_TAX_RATES);
      }
    }
  }, [settingsData]);

  const handleRateChange = (region, value) => {
    const numValue = parseFloat(value);
    if (!isNaN(numValue) && numValue >= 0 && numValue <= 100) {
      setTaxRates(prev => ({ ...prev, [region]: numValue }));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const existing = await base44.entities.AppSettings.filter({ key: 'tax_rates' });
      const data = {
        key: 'tax_rates',
        value: JSON.stringify(taxRates),
      };

      if (existing.length > 0) {
        await base44.entities.AppSettings.update(existing[0].id, data);
      } else {
        await base44.entities.AppSettings.create(data);
      }

      queryClient.invalidateQueries({ queryKey: ['appSettings', 'tax_rates'] });
      toast.success('Tax rates saved successfully');
    } catch (error) {
      toast.error('Failed to save tax rates');
      console.error(error);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setTaxRates(DEFAULT_TAX_RATES);
    toast.info('Reset to default rates');
  };

  if (user?.role !== 'admin' && user?.role !== 'finance' && user?.role !== 'contract_admin') {
    return (
      <div className="flex items-center justify-center py-20">
        <Card className="p-8 max-w-md">
          <h2 className="text-lg font-semibold mb-2">Access Denied</h2>
          <p className="text-muted-foreground text-sm">Only admin and finance users can manage tax rates.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Tax Rate Settings</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Configure tax rates for each operational region
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleReset} disabled={saving}>
            Reset to Defaults
          </Button>
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </div>

      <Card className="p-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {CANADIAN_REGIONS.map(region => (
            <div key={region} className="space-y-2">
              <Label className="text-sm font-medium">{region}</Label>
              <div className="relative">
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  max="100"
                  value={taxRates[region]}
                  onChange={(e) => handleRateChange(region, e.target.value)}
                  className="pr-8"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                  %
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Current: {taxRates[region]}%
              </p>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-6 bg-blue-50 border-blue-200">
        <h3 className="text-sm font-semibold text-blue-800 mb-2">How This Works</h3>
        <ul className="text-sm text-blue-700 space-y-1 list-disc list-inside">
          <li>Tax rates are applied automatically based on the region selected in quotes</li>
          <li>Changes take effect immediately for new quotes</li>
          <li>Existing quotes retain their original tax rates</li>
          <li>Default rates reflect current Canadian provincial/territorial tax rates</li>
        </ul>
      </Card>
    </div>
  );
}