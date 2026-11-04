/**
 * Contract-value change math for a locked contract.
 *
 * The rules themselves now live in one place — lib/addOnRollup — so the main
 * job panel, the dashboards and the backend all agree on which add-ons count
 * and how original + approved − credits = revised is calculated. This module
 * keeps the previous name/signature for existing callers.
 */
import { summarizeAddOns } from '@/lib/addOnRollup';

export const LOCKED_STATUSES = ['Sold', 'Sold Paid in Full'];

export function summarizeContractChanges(childQuotes = [], originalTotal = 0) {
  const s = summarizeAddOns(childQuotes, originalTotal);
  return {
    change_orders: s.change_orders,
    approved_changes_amount: s.approved_changes_amount,
    credits_amount: s.credits_amount,
    revised_value: s.revised_value,
  };
}