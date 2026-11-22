import React, { useMemo } from 'react';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';

const AMOUNT_TOLERANCE_PCT = 0.10; // 10% — flag if amounts are within 10% of each other
const DAYS_WINDOW = 30; // Only flag if both POs were created within 30 days of each other

function isWithinWindow(dateA, dateB) {
  if (!dateA || !dateB) return false;
  const diff = Math.abs(new Date(dateA) - new Date(dateB));
  return diff <= DAYS_WINDOW * 24 * 60 * 60 * 1000;
}

function amountsAreSimilar(a, b) {
  if (!a || !b || a === 0 || b === 0) return false;
  const avg = (a + b) / 2;
  return Math.abs(a - b) / avg <= AMOUNT_TOLERANCE_PCT;
}

/**
 * Detects potential duplicate POs from a list of MaterialOrder records.
 * Flags:
 *   1. Same vendor HD order number (finished or rough)
 *   2. Same customer name + similar total_amount within 30 days
 */
export default function PODuplicateAlert({ materialOrders }) {
  const duplicates = useMemo(() => {
    const flags = [];
    const orders = materialOrders || [];

    // Check 1: Same vendor order number
    const hdOrderNumberMap = {};
    for (const po of orders) {
      for (const num of [po.finished_vendor_order_number, po.rough_vendor_order_number].filter(Boolean)) {
        if (!hdOrderNumberMap[num]) hdOrderNumberMap[num] = [];
        hdOrderNumberMap[num].push(po);
      }
    }
    for (const [num, pos] of Object.entries(hdOrderNumberMap)) {
      if (pos.length > 1) {
        flags.push({
          type: 'duplicate_hd_order',
          label: `Duplicate HD Order Number: ${num}`,
          detail: `${pos.length} POs share the same HD order number — possible double entry.`,
          orders: pos,
        });
      }
    }

    // Check 2: Same customer + similar amount within time window
    for (let i = 0; i < orders.length; i++) {
      for (let j = i + 1; j < orders.length; j++) {
        const a = orders[i];
        const b = orders[j];
        if (!a.customer_name || !b.customer_name) continue;
        if (a.customer_name.trim().toLowerCase() !== b.customer_name.trim().toLowerCase()) continue;
        if (!amountsAreSimilar(a.total_amount, b.total_amount)) continue;
        if (!isWithinWindow(a.order_date || a.created_date, b.order_date || b.created_date)) continue;
        // Avoid duplicating flags for same pair
        const alreadyFlagged = flags.some(
          f => f.type === 'similar_amount' && f.orders.some(o => o.id === a.id) && f.orders.some(o => o.id === b.id)
        );
        if (!alreadyFlagged) {
          flags.push({
            type: 'similar_amount',
            label: `Potential Duplicate: ${a.customer_name}`,
            detail: `PO ${a.order_number} ($${(a.total_amount||0).toFixed(2)}) and PO ${b.order_number} ($${(b.total_amount||0).toFixed(2)}) are within 10% of each other for the same customer within 30 days.`,
            orders: [a, b],
          });
        }
      }
    }

    return flags;
  }, [materialOrders]);

  if (duplicates.length === 0) return null;

  return (
    <div className="mb-6 rounded-xl border border-red-300 bg-red-50 px-4 py-3">
      <div className="flex items-center gap-2 mb-3">
        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
        <p className="text-sm font-semibold text-red-900">
          {duplicates.length} Potential Duplicate PO{duplicates.length > 1 ? 's' : ''} Detected
        </p>
      </div>
      <div className="space-y-3">
        {duplicates.map((flag, i) => (
          <div key={i} className="bg-white border border-red-200 rounded-lg px-3 py-2.5">
            <p className="text-xs font-semibold text-red-800 mb-0.5">{flag.label}</p>
            <p className="text-xs text-red-700 mb-2">{flag.detail}</p>
            <div className="flex flex-wrap gap-2">
              {flag.orders.map(po => (
                <Link
                  key={po.id}
                  to={`/material-order-edit/${po.id}`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-50 border border-red-200 text-xs font-medium text-red-800 hover:bg-red-100 transition-colors"
                >
                  {po.order_number}
                  <ExternalLink className="w-3 h-3" />
                </Link>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}