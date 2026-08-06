import React, { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency } from '@/lib/quoteUtils';
import { Link2 } from 'lucide-react';

/**
 * Contract Type selector for a quote: Standard, Add-On, or Add-On Credit.
 * For Add-On Credit, pulls a display-only credit amount from the linked parent
 * job's approved (status "Credited") material-return COGS credits and persists
 * it onto quote.credit_from_parent_amount. Does not reduce the quote total.
 */
export default function ContractTypeField({ quote, setQuote, readOnly }) {
  const effectiveType = quote.contract_type || (quote.parent_quote_id ? 'Add-On' : 'Standard');
  const parentId = quote.parent_quote_id;

  const { data: parentQuote } = useQuery({
    queryKey: ['parent-quote', parentId],
    queryFn: () => base44.entities.Quote.get(parentId),
    enabled: !!parentId && effectiveType !== 'Standard',
  });

  const { data: parentOrders = [] } = useQuery({
    queryKey: ['parent-material-orders-credit', parentId],
    queryFn: () => base44.entities.MaterialOrder.filter({ quote_id: parentId }),
    enabled: !!parentId && effectiveType === 'Add-On Credit',
  });
  const orderIds = useMemo(() => parentOrders.map(o => o.id), [parentOrders]);
  const ordersKey = orderIds.length ? orderIds.join(',') : 'none';
  const { data: creditedReturns = [] } = useQuery({
    queryKey: ['parent-credited-returns', ordersKey],
    queryFn: () => base44.entities.MaterialReturn.filter({ material_order_id: { $in: orderIds }, status: 'Credited' }),
    enabled: orderIds.length > 0 && effectiveType === 'Add-On Credit',
  });
  const creditAmount = useMemo(
    () => creditedReturns.reduce((s, r) => s + (Number(r.cogs_credit_amount) || 0), 0),
    [creditedReturns]
  );

  useEffect(() => {
    if (effectiveType === 'Add-On Credit' && quote.credit_from_parent_amount !== creditAmount) {
      setQuote(p => ({ ...p, credit_from_parent_amount: creditAmount }));
    } else if (effectiveType !== 'Add-On Credit' && quote.credit_from_parent_amount) {
      setQuote(p => ({ ...p, credit_from_parent_amount: 0 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creditAmount, effectiveType]);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-3">
        <Label className="text-xs text-muted-foreground whitespace-nowrap">Contract Type</Label>
        <Select value={effectiveType} onValueChange={v => setQuote(p => ({ ...p, contract_type: v }))} disabled={readOnly}>
          <SelectTrigger className="w-44 h-8 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="Standard">Standard</SelectItem>
            <SelectItem value="Add-On">Add-On</SelectItem>
            <SelectItem value="Add-On Credit">Add-On Credit</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {effectiveType === 'Add-On Credit' && (
        <div className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">Credit from parent job (approved material returns):</span>
          <span className="font-semibold text-amber-700">{formatCurrency(creditAmount)}</span>
          {!parentId && <span className="text-destructive">— link a parent job to pull credit</span>}
          {parentId && creditAmount === 0 && <span className="text-muted-foreground/60">(no credited returns yet)</span>}
        </div>
      )}
      {effectiveType !== 'Standard' && parentId && parentQuote && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link2 className="w-3 h-3" /> Linked to {parentQuote.quote_number || 'parent quote'} — {parentQuote.customer_name}
        </div>
      )}
    </div>
  );
}