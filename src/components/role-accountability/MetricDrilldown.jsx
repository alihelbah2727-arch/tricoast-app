import React from 'react';
import { Link } from 'react-router-dom';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { formatCurrency } from '@/lib/quoteUtils';
import { formatPersonName } from '@/lib/displayName';

function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(typeof d === 'string' && !d.includes('T') ? d + 'T12:00:00' : d);
  if (isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

// Column definitions per drilldown record type. Each cell may take (record, ctx)
// where ctx = { quoteById, nameByEmail } for cross-entity lookups.
const COLS = {
  quote: [
    { header: 'Customer', cell: r => r.customer_name || '—' },
    { header: 'Quote #', cell: r => r.quote_number || '—', link: r => `/quote/${r.id}` },
    { header: 'Status', cell: r => r.status || '—' },
    { header: 'Reno', cell: r => r.renovation_type || '—' },
    { header: 'Rep', cell: (r, ctx) => formatPersonName(r.sales_rep_name || ctx?.nameByEmail?.[String(r.sales_rep_email || '').toLowerCase()]) || r.sales_rep_email || '—' },
    { header: 'Sold', cell: r => fmtDate(r.sold_date) },
    { header: 'Start', cell: r => fmtDate(r.job_start_date) },
  ],
  po: [
    { header: 'Order #', cell: r => r.order_number || '—', link: r => `/material-order-edit/${r.id}` },
    { header: 'Quote #', cell: r => r.quote_number || '—', link: r => r.quote_id ? `/quote/${r.quote_id}` : null },
    { header: 'PO Status', cell: r => r.po_status || '—' },
    { header: 'Approval', cell: r => r.approval_status || '—' },
    { header: 'Delivery', cell: r => fmtDate(r.delivery_date) },
    { header: 'Credit Claim', cell: r => r.credit_claim_status || '—' },
  ],
  materialRequest: [
    { header: 'Material', cell: r => r.material_name || '—' },
    { header: 'Qty', cell: r => `${r.quantity || 1} ${r.qty_unit || ''}`.trim() },
    { header: 'Quote #', cell: r => r.quote_number || '—', link: r => r.quote_id ? `/quote/${r.quote_id}` : null },
    { header: 'Requested By', cell: r => r.requested_by_name || '—' },
    { header: 'Needed By', cell: r => fmtDate(r.needed_by_date) },
    { header: 'Status', cell: r => r.status || '—' },
  ],
  customLine: [
    { header: 'Line Item', cell: r => r.line_item_name || '—' },
    { header: 'Quote #', cell: (r, ctx) => ctx?.quoteById?.[r.quote_id]?.quote_number || '—', link: r => r.quote_id ? `/quote/${r.quote_id}` : null },
    { header: 'Category', cell: r => r.category || '—' },
    { header: 'Unit Price', cell: r => formatCurrency(r.unit_price || 0) },
    { header: 'Approval', cell: r => r.approval_status || '—' },
    { header: 'Created', cell: r => fmtDate(r.created_date) },
  ],
  escalation: [
    { header: 'Title', cell: r => r.title || '—' },
    { header: 'Customer', cell: r => r.customer_name || '—' },
    { header: 'Priority', cell: r => r.priority || '—' },
    { header: 'Status', cell: r => r.status || '—' },
    { header: 'Raised', cell: r => fmtDate(r.date_raised) },
  ],
  roughList: [
    { header: 'Quote #', cell: r => r.quote_number || '—', link: r => r.quote_id ? `/quote/${r.quote_id}` : null },
    { header: 'Status', cell: r => r.status || '—' },
    { header: 'Created', cell: r => fmtDate(r.created_date) },
  ],
  paymentReport: [
    { header: 'Quote #', cell: (r, ctx) => ctx?.quoteById?.[r.quote_id]?.quote_number || '—', link: r => r.quote_id ? `/quote/${r.quote_id}` : null },
    { header: 'P1', cell: r => `${formatCurrency(r.payment_1_amount || 0)} ${r.payment_1_verified ? '✓' : '○'}` },
    { header: 'P2', cell: r => `${formatCurrency(r.payment_2_amount || 0)} ${r.payment_2_verified ? '✓' : '○'}` },
    { header: 'P3', cell: r => `${formatCurrency(r.payment_3_amount || 0)} ${r.payment_3_verified ? '✓' : '○'}` },
  ],
};

const TYPE_LABEL = {
  quote: 'job',
  po: 'purchase order',
  materialRequest: 'material request',
  customLine: 'custom line item',
  escalation: 'escalation',
  roughList: 'rough material list',
  paymentReport: 'payment report',
};

/**
 * Right-side sheet listing the exact records behind a clicked metric card.
 * Receives a { title, type, records } payload from RoleAccountability.
 */
export default function MetricDrilldown({ drilldown, nameByEmail, quoteById, onClose }) {
  const open = !!drilldown;
  const records = drilldown?.records || [];
  const type = drilldown?.type;
  const cols = type ? COLS[type] || [] : [];
  const ctx = { quoteById, nameByEmail };
  const label = TYPE_LABEL[type] || 'record';

  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) onClose?.(); }}>
      <SheetContent side="right" className="w-full sm:max-w-2xl flex flex-col">
        <SheetHeader>
          <SheetTitle>{drilldown?.title || 'Details'}</SheetTitle>
          <SheetDescription>
            {records.length} {label}{records.length === 1 ? '' : 's'}
          </SheetDescription>
        </SheetHeader>
        <div className="mt-4 -mx-6 px-6 flex-1 overflow-y-auto">
          {records.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">No records.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 sticky top-0 z-10">
                  <tr>
                    {cols.map((c, i) => (
                      <th key={i} className="text-left font-semibold text-muted-foreground px-3 py-2 whitespace-nowrap">{c.header}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {records.map((r, idx) => (
                    <tr key={r.id || idx} className="hover:bg-muted/30">
                      {cols.map((c, i) => {
                        const href = c.link ? c.link(r) : null;
                        const content = c.cell(r, ctx);
                        return (
                          <td key={i} className="px-3 py-2 whitespace-nowrap align-top">
                            {href ? (
                              <Link to={href} onClick={onClose} className="text-primary hover:underline font-medium">{content}</Link>
                            ) : (
                              content
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}