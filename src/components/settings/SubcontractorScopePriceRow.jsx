import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { SCOPE_TRADES, standardScopePrice } from '@/lib/contractorScopePricing';

const fmt = (n) => Number(n || 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD' });

const initialValues = (overrides) => {
  const out = {};
  SCOPE_TRADES.forEach(trade => {
    const row = overrides.find(r => r.trade === trade);
    out[trade] = row && row.custom_price != null ? String(row.custom_price) : '';
  });
  return out;
};

/**
 * One catalog service in the subcontractor pricing manager: standard catalog
 * scope prices on the left of each field, this subcontractor's custom price in it.
 */
export default function SubcontractorScopePriceRow({ service, subcontractor, overrides = [], onSaved }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useState(() => initialValues(overrides));
  const [saving, setSaving] = useState(false);

  const byTrade = useMemo(
    () => Object.fromEntries(overrides.map(r => [r.trade, r])),
    [overrides],
  );

  const dirty = SCOPE_TRADES.some(trade => {
    const saved = byTrade[trade]?.custom_price;
    const current = values[trade];
    if (current === '' || current === null || current === undefined) return saved != null;
    return saved == null || Number(saved) !== Number(current);
  });

  const handleSave = async () => {
    setSaving(true);
    try {
      for (const trade of SCOPE_TRADES) {
        const raw = values[trade];
        const existing = byTrade[trade];
        const hasValue = raw !== '' && raw !== null && raw !== undefined && Number.isFinite(Number(raw));
        if (hasValue && (!existing || Number(existing.custom_price) !== Number(raw))) {
          const payload = {
            subcontractor_id: subcontractor.id || '',
            subcontractor_name: subcontractor.name,
            service_id: service.id || '',
            service_number: service.service_number != null ? String(service.service_number) : '',
            line_item: service.line_item || '',
            service_title: service.title || service.service_title || '',
            region: service.region || '',
            renovation_type: service.renovation_type || '',
            trade,
            standard_price: standardScopePrice(service, trade),
            custom_price: Number(raw),
          };
          if (existing) {
            await base44.entities.SubcontractorScopePrice.update(existing.id, payload);
          } else {
            await base44.entities.SubcontractorScopePrice.create(payload);
          }
        } else if (!hasValue && existing) {
          await base44.entities.SubcontractorScopePrice.delete(existing.id);
        }
      }
      queryClient.invalidateQueries({ queryKey: ['subcontractor-scope-prices'] });
      toast.success(`Rates saved for ${subcontractor.name}`);
      if (onSaved) onSaved();
    } catch {
      toast.error('Failed to save rates');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border border-border/60 bg-card p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground truncate">{service.line_item || service.service_title}</p>
          <p className="text-xs text-muted-foreground truncate">
            {[service.service_number, service.title || service.service_title, service.region].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Button size="sm" className="h-7 shrink-0" disabled={!dirty || saving} onClick={handleSave}>
          {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Save'}
        </Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2.5">
        {SCOPE_TRADES.map(trade => {
          const standard = standardScopePrice(service, trade);
          return (
            <div key={trade}>
              <label className="text-[11px] font-medium text-muted-foreground">{trade}</label>
              <Input
                type="number"
                min="0"
                step="0.01"
                className="h-8 text-sm mt-0.5"
                placeholder={standard > 0 ? String(standard) : '—'}
                aria-label={`${trade} rate for ${service.line_item || service.service_title}`}
                value={values[trade]}
                onChange={e => setValues(v => ({ ...v, [trade]: e.target.value }))}
              />
              <p className="text-[10px] text-muted-foreground mt-0.5">std {fmt(standard)}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}