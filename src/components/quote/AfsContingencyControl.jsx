import React from 'react';
import { Switch } from '@/components/ui/switch';
import { useAfsLabels } from '@/lib/i18n/afsFr';

// Internal-only contingency for an AFS add-on. The amount is stored on the
// add-on but is never part of its subtotal / tax / total, line items or notes,
// so it does not appear on the AFS quote or contract.
export default function AfsContingencyControl({ enabled, amount, onEnabledChange, onAmountChange, disabled, compact = false }) {
  const tx = useAfsLabels();
  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full border ${compact ? 'px-2 py-0.5' : 'px-2.5 py-1'}`}
      style={{
        background: enabled ? '#fffbeb' : '#f1f5f9',
        borderColor: enabled ? '#f59e0b' : '#e2e8f0',
      }}
      title={tx('Internal contingency price. Not shown on the AFS quote or contract, and not included in its totals.')}
    >
      <Switch
        checked={!!enabled}
        onCheckedChange={onEnabledChange}
        disabled={disabled}
        aria-label={tx('Add contingency price')}
        className="h-4 w-7 [&>span]:h-3 [&>span]:w-3 data-[state=checked]:[&>span]:translate-x-3"
      />
      <span className="text-[10px] font-semibold" style={{ color: enabled ? '#92400e' : '#64748b' }}>
        {tx('Contingency')}
      </span>
      {enabled ? (
        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold" style={{ color: '#92400e' }}>
          $
          <input
            type="number"
            min="0"
            step="0.01"
            value={amount}
            disabled={disabled}
            onChange={(e) => onAmountChange(e.target.value)}
            placeholder="0.00"
            aria-label={tx('Contingency amount')}
            className="w-20 h-5 px-1 text-[11px] rounded border bg-white text-right"
            style={{ borderColor: '#fcd34d', color: '#0f172a' }}
          />
          <span className="text-[9px] font-medium ml-1" style={{ color: '#a16207' }}>{tx('internal')}</span>
        </span>
      ) : (
        <span className="text-[10px]" style={{ color: '#94a3b8' }}>{tx('Off')}</span>
      )}
    </div>
  );
}