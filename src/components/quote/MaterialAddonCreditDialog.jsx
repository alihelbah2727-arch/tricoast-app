import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { MinusCircle, Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { generateQuoteNumber } from '@/lib/quoteUtils';
import { toast } from 'sonner';

// Effective charged amount for a material line item — materials store their
// value across several fields, so consider any positive one when offering credits.
const materialCreditAmount = (m) => {
  const qty = m.quantity || 1;
  if ((m.price_per_unit_sold || 0) > 0) return m.price_per_unit_sold * qty;
  if ((m.total_allowance || 0) > 0) return m.total_allowance;
  if ((m.unit_price || 0) > 0) return m.unit_price * qty;
  if ((m.retail || 0) > 0) return m.retail * qty;
  return 0;
};

/**
 * Reusable "Create Material Add-on or Credit" flow.
 *
 * When opened, it creates a child add-on quote (copying the parent's service +
 * material line items), then presents the credit-back selection. The user can
 * select parent line items to credit back as negative amounts, or skip and
 * open the new add-on blank. Either way the user lands on the new add-on's
 * Quote Builder.
 */
export default function MaterialAddonCreditDialog({ open, onOpenChange, parentQuote, onSaved }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [newQuoteId, setNewQuoteId] = useState(null);
  const [parentServices, setParentServices] = useState([]);
  const [parentMaterials, setParentMaterials] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [applying, setApplying] = useState(false);
  const createdRef = useRef(null);

  // Create the child add-on quote (with copied lines) when the dialog opens.
  useEffect(() => {
    if (!open || !parentQuote) return;
    // Guard against duplicate creation if the effect re-runs for the same parent.
    if (createdRef.current === parentQuote.id) return;
    createdRef.current = parentQuote.id;

    let cancelled = false;
    (async () => {
      setCreating(true);
      try {
        const {
          id, created_date, updated_date, created_by_id,
          rep_signature, rep_signature_date,
          customer_signature, customer_signature_date, customer_printed_name,
          signed_contract_url, signed_contract_uploaded_by, signed_contract_uploaded_date,
          approval_status, approval_notes, approved_by, approval_requested_at,
          scheduling_notified, scheduling_ready, scheduling_ready_checked_at, scheduling_ready_missing,
          trade_start_dates, materials_completion_notified,
          ...rest
        } = parentQuote;

        const newQuote = await base44.entities.Quote.create({
          ...rest,
          quote_number: generateQuoteNumber(),
          parent_quote_id: id,
          status: 'Pending',
          quote_date: new Date().toISOString().split('T')[0],
          approval_status: 'not_required',
          service_total: 0, material_total: 0, management_fee: 0,
          subtotal: 0, total: 0, monthly_loan_estimate: 0, commission_amount: 0,
        });
        if (cancelled) return;

        const services = await base44.entities.ServiceLineItem.filter({ quote_id: id });
        if (cancelled) return;
        for (const s of services) {
          const { id: sid, created_date: scd, updated_date: sud, created_by: scb, ...sRest } = s;
          await base44.entities.ServiceLineItem.create({ ...sRest, quote_id: newQuote.id });
        }
        const materials = await base44.entities.MaterialLineItem.filter({ quote_id: id });
        if (cancelled) return;
        for (const m of materials) {
          const { id: mid, created_date: mcd, updated_date: mud, created_by: mcb, ...mRest } = m;
          await base44.entities.MaterialLineItem.create({ ...mRest, quote_id: newQuote.id });
        }
        if (cancelled) return;

        const billableServices = services.filter(s => s.line_item_name && !s.is_optional && (s.unit_price || 0) > 0);
        const billableMaterials = materials.filter(m => m.material && materialCreditAmount(m) > 0);

        setNewQuoteId(newQuote.id);
        setParentServices(billableServices);
        setParentMaterials(billableMaterials);
        setSelected(new Set());
      } catch (e) {
        toast.error('Failed to create add-on: ' + (e?.message || 'Unknown error'));
        onOpenChange(false);
      } finally {
        if (!cancelled) setCreating(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, parentQuote?.id]);

  // Reset the creation guard when the dialog closes so it can be re-opened.
  useEffect(() => {
    if (!open) {
      createdRef.current = null;
      setNewQuoteId(null);
      setParentServices([]);
      setParentMaterials([]);
      setSelected(new Set());
    }
  }, [open]);

  const finish = (navigateToNew) => {
    onOpenChange(false);
    onSaved?.({ newQuoteId });
    queryClient.invalidateQueries({ queryKey: ['quotes'] });
    queryClient.invalidateQueries({ queryKey: ['childAddOnQuotes', parentQuote?.id] });
    if (navigateToNew && newQuoteId) navigate(`/quote/${newQuoteId}`);
  };

  const skip = () => finish(true);

  const applyCredits = async () => {
    if (selected.size === 0) return;
    setApplying(true);
    try {
      // Clear all copied line items first so only the chosen credits remain.
      await Promise.all([
        base44.entities.ServiceLineItem.deleteMany({ quote_id: newQuoteId }),
        base44.entities.MaterialLineItem.deleteMany({ quote_id: newQuoteId }),
      ]);
      const toCreditServices = parentServices.filter(s => selected.has(`s:${s.id}`));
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
      const toCreditMaterials = parentMaterials.filter(m => selected.has(`m:${m.id}`));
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
      toast.success('Add-on created with credits applied');
      finish(true);
    } catch (e) {
      toast.error('Failed to apply credits: ' + (e?.message || 'Unknown error'));
    } finally {
      setApplying(false);
    }
  };

  const toggle = (key) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!applying && !creating) onOpenChange(o); }}>
      <DialogContent className="max-w-2xl w-[95vw] flex flex-col max-h-[80vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <MinusCircle className="w-4 h-4 text-amber-600" /> Create Material Add-on / Credit
          </DialogTitle>
        </DialogHeader>

        {creating ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Creating add-on contract…</p>
          </div>
        ) : (
          <div className="flex flex-col flex-1 overflow-hidden py-2 space-y-3">
            <p className="text-sm text-muted-foreground">
              Select any line items to credit back to the customer on this add-on contract. Credits will be added as negative amounts. Skip to open the add-on with the parent's full line items copied across.
            </p>
            {parentServices.length === 0 && parentMaterials.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">No billable line items to credit. Skip to open the add-on and add items manually.</p>
            ) : (
              <div className="border rounded-lg flex-1 overflow-y-auto divide-y">
                {parentServices.map(s => {
                  const key = `s:${s.id}`;
                  const checked = selected.has(key);
                  return (
                    <label key={key} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/40 cursor-pointer w-full overflow-hidden">
                      <Checkbox checked={checked} onCheckedChange={() => toggle(key)} />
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
                  const checked = selected.has(key);
                  const amount = materialCreditAmount(m);
                  return (
                    <label key={key} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/40 cursor-pointer w-full overflow-hidden">
                      <Checkbox checked={checked} onCheckedChange={() => toggle(key)} />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium truncate flex items-center gap-1.5">
                          {m.material}
                          <span className="text-[9px] uppercase tracking-wide px-1 py-0.5 rounded bg-blue-50 text-blue-600 border border-blue-100">Material</span>
                        </div>
                        {m.description && <div className="text-[10px] text-muted-foreground truncate">{m.description}</div>}
                      </div>
                      <div className="text-xs font-semibold text-right shrink-0 text-red-600 min-w-[70px]">
                        −${Math.abs(amount).toFixed(2)}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
            {selected.size > 0 && (
              <p className="text-xs text-muted-foreground">
                {selected.size} item{selected.size !== 1 ? 's' : ''} will be added as credits on the add-on contract.
              </p>
            )}
          </div>
        )}

        {!creating && (
          <DialogFooter className="gap-2">
            <Button variant="ghost" size="sm" onClick={skip} disabled={applying}>
              Skip — Open Add-On
            </Button>
            <Button size="sm" onClick={applyCredits} disabled={selected.size === 0 || applying} className="gap-1.5">
              {applying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MinusCircle className="w-3.5 h-3.5" />}
              {applying ? 'Applying…' : 'Apply Credits & Open Add-On'}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}