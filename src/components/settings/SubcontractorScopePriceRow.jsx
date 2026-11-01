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
    <div className="rounded-[11px] border border-[#eae0d2] bg-white px-3.5 py-3">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-[650] text-[#30271f]">{service.line_item || service.service_title}</p>
          <p className="truncate text-[11px] text-[#746557]">
            {[service.service_number, service.title || service.service_title, service.region].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Button
          size="sm"
          className="h-7 shrink-0 rounded-[7px] bg-[#e65f2e] text-[11px] font-[650] text-white shadow-[0_2px_5px_#e65f2e33] hover:bg-[#d3541f]"
          disabled={!dirty || saving}
          onClick={handleSave}
        >
          {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Save'}
        </Button>
      </div>

      <div className="mt-2.5 grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-4">
        {SCOPE_TRADES.map(trade => {
          const standard = standardScopePrice(service, trade);
          return (
            <div key={trade} className="min-w-0 rounded-[9px] border border-[#eee3d4] bg-[#fffdfa] px-2.5 py-2">
              <div className="flex min-w-0 items-baseline justify-between gap-1">
                <label className="shrink-0 text-[11px] font-[650] text-[#5b493a]">{trade}</label>
                <span className="truncate text-[10px] text-[#948477]" title="Original catalog price">
                  Catalog {standard > 0 ? fmt(standard) : '—'}
                </span>
              </div>
              <Input
                type="number"
                min="0"
                step="0.01"
                className="mt-1 h-8 rounded-[7px] border-[#ded2c3] bg-white text-[13px] text-[#514438] shadow-none placeholder:text-[#a8998a] focus-visible:ring-0 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#e65f2e55]"
                placeholder={standard > 0 ? String(standard) : '—'}
                aria-label={`${trade} rate for ${service.line_item || service.service_title}`}
                value={values[trade]}
                onChange={e => setValues(v => ({ ...v, [trade]: e.target.value }))}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}