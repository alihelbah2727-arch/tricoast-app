import React, { useState, useEffect } from 'react';
import { Wallet, CheckCircle2 } from 'lucide-react';

/**
 * Inline editable chip for the consultant commission paid against a single
 * payment installment (commission_paid_1/2/3 on the QuoteReport).
 * Shows a dollar input that commits on blur/Enter; highlights when non-zero.
 */
export default function CommissionPaidChip({ amount = 0, onSave, saving, disabled, onDraftChange }) {
  const [val, setVal] = useState(amount ? String(amount) : '');

  useEffect(() => {
    setVal(amount ? String(amount) : '');
    onDraftChange?.('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amount]);

  const commit = () => {
    if (disabled) return;
    // An empty (or unreadable) box means "no change". It used to be saved as $0,
    // which erased the commission finance had already recorded for that
    // installment. Setting a payout back to zero is explicit: type 0, or Unmark.
    const n = parseFloat(val);
    if (String(val ?? '').trim() === '' || !Number.isFinite(n)) {
      setVal(amount ? String(amount) : '');
      return;
    }
    const cleaned = Math.round(n * 100) / 100;
    if (cleaned !== (amount || 0)) onSave(cleaned);
  };

  return (
    <div className={`flex items-center gap-1.5 px-1.5 py-1 rounded-md border text-xs transition-colors ${
      amount > 0
        ? 'bg-purple-50 border-purple-200 text-purple-700'
        : 'bg-muted/40 border-border/50 text-muted-foreground'
    }`}>
      <Wallet className="w-3 h-3 shrink-0" />
      <span className="text-[10px] font-medium shrink-0">Consultant</span>
      <div className="relative">
        <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground pointer-events-none">$</span>
        <input
          type="text"
          inputMode="decimal"
          value={val}
          onChange={(e) => { setVal(e.target.value); onDraftChange?.(e.target.value); }}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.target.blur(); } }}
          placeholder="0"
          disabled={saving || disabled}
          className="h-6 w-20 pl-4 pr-1 text-xs rounded border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50"
        />
      </div>
      {amount > 0 && <CheckCircle2 className="w-3 h-3 shrink-0 text-purple-600" />}
    </div>
  );
}