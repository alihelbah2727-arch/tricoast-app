import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { getCriticalGates } from '@/lib/schedulingGates';

/**
 * Resolves the scheduling gate (Payment 1 verified + Contract signed) for a
 * quote, inheriting the parent quote's P1 / add-on payment verification when
 * the quote is an add-on child (parent_quote_id set).
 *
 * Add-on and AFS child quotes don't carry their own P1 verification — their
 * payment is verified via `addon_payment_verified` on the PARENT's
 * QuoteReport. Without that inheritance the child's scheduling actions stay
 * locked (yellow) even after the parent is verified, while the dashboard's
 * P1 badge (which already inherits) shows green.
 *
 * @returns {{ gate, p1Verified, reports }} where `reports` are the quote's OWN
 *   QuoteReport records (handy for payment display fields).
 */
export function useSchedulingGate(quote) {
  const quoteId = quote?.id;
  const parentId = quote?.parent_quote_id;

  const { data: reports = [] } = useQuery({
    queryKey: ['scheduling-gate-reports', quoteId],
    queryFn: async () => base44.entities.QuoteReport.filter({ quote_id: quoteId }),
    enabled: !!quoteId,
    staleTime: 30000,
  });

  const { data: parentReports = [] } = useQuery({
    queryKey: ['scheduling-gate-reports', parentId],
    queryFn: async () => base44.entities.QuoteReport.filter({ quote_id: parentId }),
    enabled: !!parentId,
    staleTime: 30000,
  });

  const { data: parentQuote = null } = useQuery({
    queryKey: ['scheduling-gate-parent-quote', parentId],
    queryFn: async () => {
      const list = await base44.entities.Quote.filter({ id: parentId });
      return list && list[0] ? list[0] : null;
    },
    enabled: !!parentId,
    staleTime: 30000,
  });

  const ownP1 = (reports || []).some(r => r.payment_1_verified);
  const parentP1 = (parentReports || []).some(r => r.payment_1_verified || r.addon_payment_verified);
  const p1Verified = ownP1 || parentP1;

  // Add-on/AFS children usually don't carry their own signed contract — the
  // parent's signed contract covers the job. Inherit the parent's signature
  // fields when the child has none so the contract gate doesn't keep actions
  // locked after the parent contract is signed.
  const hasOwnContract = !!(quote?.customer_signature_date || quote?.customer_signature || quote?.signed_contract_url);
  const effectiveQuote = (!parentId || hasOwnContract)
    ? quote
    : {
        ...quote,
        customer_signature_date: parentQuote?.customer_signature_date || quote?.customer_signature_date,
        customer_signature: parentQuote?.customer_signature || quote?.customer_signature,
        signed_contract_url: parentQuote?.signed_contract_url || quote?.signed_contract_url,
      };

  const gate = getCriticalGates({ quote: effectiveQuote, p1Verified });

  return { gate, p1Verified, reports: reports || [] };
}