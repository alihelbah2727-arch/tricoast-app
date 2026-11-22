import { CHECKLIST_STEPS } from '@/components/purchasing/PurchasingChecklist';

// Shared source of truth for the 9-step purchasing checklist shown in the
// Material Orders tab. Derives each step's completion from the quote, report,
// material order, line items, and rough material lists, then applies any
// manual overrides stored on the MaterialOrder (checklist_overrides).
//
// Used by the PO job view progress bar, the Material Orders tab checklist, and
// the Purchasing Hub checklist rows so every surface shows the same progress.
export function computePurchasingChecklistSteps({ quote, report, materialOrder, materialLineItems, roughMaterialLists }) {
  // Optional materials are not ordered, so exclude them from PO-sent readiness.
  const items = (materialLineItems || []).filter(m => m.quote_id === quote.id && !m.is_optional);
  const poItems = items.filter(m => m.material);
  const poTotal = poItems.length;
  const poSent = poItems.filter(m => m.po_sent_date).length;
  const poComplete = poTotal > 0 && poSent === poTotal;
  const anyOrdered = !!materialOrder?.po_email_sent_date
    || !!materialOrder?.finished_vendor_order_date
    || !!materialOrder?.rough_vendor_order_date;
  const poDone = poComplete || anyOrdered;
  const poPartial = !poDone && poSent > 0;

  const onlineItems = items.filter(m => m.source === 'Online');
  const hasOnlineOrderDate = onlineItems.length > 0 && onlineItems.every(m => m.eta);
  const onlineReceived = !!materialOrder?.online_order_received;
  const hasRoughMaterials = (roughMaterialLists || []).some(r => r.quote_id === quote.id);
  const roughApproved = (roughMaterialLists || []).filter(r => r.quote_id === quote.id).some(r => r.status === 'approved')
    || !!materialOrder?.rough_materials_approved_date;

  const steps = {
    p1_verified:         !!report?.payment_1_verified,
    po_sent:             poDone,
    quotes_received:     !!materialOrder?.quotes_received_date,
    online_order_placed: onlineItems.length === 0 || (hasOnlineOrderDate && onlineReceived),
    rough_materials:     hasRoughMaterials,
    rough_approved:      roughApproved,
    final_order_sent:    !!materialOrder?.final_order_sent_date || !!materialOrder?.finished_vendor_order_date || !!materialOrder?.rough_vendor_order_date,
    order_confirmation:  !!materialOrder?.order_confirmation_received_date,
    materials_delivered: !!materialOrder?.materials_arrived_date,
  };

  const poSentState = {
    total: poTotal,
    sent: poSent,
    done: poDone,
    partial: poPartial,
    unsent: poItems.filter(m => !m.po_sent_date).map(m => m.material),
  };

  const overrides = (materialOrder && materialOrder.checklist_overrides) || {};
  const effective = {};
  CHECKLIST_STEPS.forEach(s => {
    const has = Object.prototype.hasOwnProperty.call(overrides, s.key);
    effective[s.key] = has ? !!overrides[s.key] : steps[s.key];
  });

  const completedCount = Object.values(effective).filter(Boolean).length;
  const pct = Math.round((completedCount / CHECKLIST_STEPS.length) * 100);
  const allDone = completedCount === CHECKLIST_STEPS.length;

  return { steps, poSentState, overrides, effective, completedCount, pct, allDone };
}