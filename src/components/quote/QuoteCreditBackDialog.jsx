import React, { useEffect, useState } from 'react';
import { MinusCircle } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { useLanguage } from '@/lib/LanguageContext';

// Effective charged amount for a material line item — materials store their
// value across several fields (price_per_unit_sold, total_allowance,
// unit_price, retail), so consider any positive one when offering credits.
export const materialCreditAmount = (m) => {
  const qty = m.quantity || 1;
  if ((m.price_per_unit_sold || 0) > 0) return m.price_per_unit_sold * qty;
  if ((m.total_allowance || 0) > 0) return m.total_allowance;
  if ((m.unit_price || 0) > 0) return m.unit_price * qty;
  if ((m.retail || 0) > 0) return m.retail * qty;
  return 0;
};

// Shown right after an add-on quote is generated from a parent quote: the rep
// picks which of the parent's services/materials come back as credits on the
// new add-on. Closing the dialog at all moves on to the new quote.
export default function QuoteCreditBackDialog({ dialog, busy = false, onDone }) {
  const { t, tp } = useLanguage();
  const [selectedCreditIds, setSelectedCreditIds] = useState(new Set());

  useEffect(() => {
    setSelectedCreditIds(new Set());
  }, [dialog?.newQuoteId]);

  if (!dialog) return null;

  const { newQuoteId, parentServices = [], parentMaterials = [] } = dialog;
  const finish = () => onDone(newQuoteId);

  const toggle = (key) => (val) => {
    setSelectedCreditIds(prev => {
      const next = new Set(prev);
      if (val) next.add(key); else next.delete(key);
      return next;
    });
  };

  // Every copied line starts out empty so a skip leaves the add-on blank.
  const clearCopiedLines = () => Promise.all([
    base44.entities.ServiceLineItem.deleteMany({ quote_id: newQuoteId }),
    base44.entities.MaterialLineItem.deleteMany({ quote_id: newQuoteId }),
  ]);

  const applyCredits = async () => {
    await clearCopiedLines();
    // Add selected services as negative credits
    const toCreditServices = parentServices.filter(s => selectedCreditIds.has(`s:${s.id}`));
    for (const s of toCreditServices) {
      const { id: sid, created_date, updated_date, created_by, ...sRest } = s;
      await base44.entities.ServiceLineItem.create({
        ...sRest,
        quote_id: newQuoteId,
        unit_price: -(s.unit_price || 0),
        total_price: -(s.unit_price || 0) * (s.quantity || 1),
        line_item_name: `CREDIT — ${s.line_item_name}`,
        is_custom: true,
        approval_status: 'N/A',
      });
    }
    // Add selected materials as negative credits.
    // The credit value is stored solely in unit_price (negative); all other
    // price fields are zeroed so calculateQuoteTotals treats it as a raw
    // credit (no 55% markup) that reduces the balance — and can drive it negative.
    const toCreditMaterials = parentMaterials.filter(m => selectedCreditIds.has(`m:${m.id}`));
    for (const m of toCreditMaterials) {
      const { id: mid, created_date, updated_date, created_by, ...mRest } = m;
      await base44.entities.MaterialLineItem.create({
        ...mRest,
        quote_id: newQuoteId,
        unit_price: -materialCreditAmount(m),
        material_allowance: 0,
        retail: 0,
        total_allowance: 0,
        price_per_unit_sold: 0,
        material: `CREDIT — ${m.material}`,
        is_required: false,
      });
    }
    finish();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) finish(); }}>
      <DialogContent className="max-w-2xl w-[95vw] flex flex-col max-h-[80vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <MinusCircle className="w-4 h-4 text-amber-600" /> {t('quotes.creditBack')}
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-col flex-1 overflow-hidden py-2 space-y-3">
          <p className="text-sm text-muted-foreground">
            {t('quotes.creditBackBody')}
          </p>
          <div className="border rounded-lg flex-1 overflow-y-auto divide-y">
            {parentServices.map(s => {
              const key = `s:${s.id}`;
              return (
                <label key={key} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/40 cursor-pointer w-full overflow-hidden">
                  <Checkbox checked={selectedCreditIds.has(key)} onCheckedChange={toggle(key)} />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium truncate">{s.line_item_name}</div>
                    {s.description && <div className="text-[10px] text-muted-foreground truncate">{s.description}</div>}
                  </div>
                  <div className="text-xs font-semibold text-right shrink-0 text-red-600 min-w-[70px]">
                    −${(s.unit_price * (s.quantity || 1)).toFixed(2)}
                  </div>
                </label>
              );
            })}
            {parentMaterials.map(m => {
              const key = `m:${m.id}`;
              return (
                <label key={key} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/40 cursor-pointer w-full overflow-hidden">
                  <Checkbox checked={selectedCreditIds.has(key)} onCheckedChange={toggle(key)} />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium truncate flex items-center gap-1.5">
                      {m.material}
                      <span className="text-[9px] uppercase tracking-wide px-1 py-0.5 rounded bg-blue-50 text-blue-600 border border-blue-100">Material</span>
                    </div>
                    {m.description && <div className="text-[10px] text-muted-foreground truncate">{m.description}</div>}
                  </div>
                  <div className="text-xs font-semibold text-right shrink-0 text-red-600 min-w-[70px]">
                    −${Math.abs(materialCreditAmount(m)).toFixed(2)}
                  </div>
                </label>
              );
            })}
          </div>
          {selectedCreditIds.size > 0 && (
            <p className="text-xs text-muted-foreground">
              {tp('quotes.creditCount', selectedCreditIds.size)}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2">
          <button
            className="text-sm text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
            onClick={async () => { await clearCopiedLines(); finish(); }}
          >
            {t('quotes.skipCredits')}
          </button>
          <button
            disabled={selectedCreditIds.size === 0 || busy}
            onClick={applyCredits}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors"
          >
            {t('quotes.applyCredits')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}