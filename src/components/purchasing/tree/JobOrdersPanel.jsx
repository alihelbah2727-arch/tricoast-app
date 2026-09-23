import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Package, ExternalLink, CheckCircle2, Clock, Truck, Store } from 'lucide-react';
import { Button } from '@/components/ui/button';

const PO_STATUS = {
  Pending: { label: 'Pending', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  Ordered: { label: 'Ordered', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  Received: { label: 'Received', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

const APPROVAL = {
  not_required: null,
  pending_approval: { label: 'Pending Approval', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Rejected', cls: 'bg-red-50 text-red-700 border-red-200' },
};

function Pill({ label, cls }) {
  return <span className={`text-[10px] font-medium rounded-full px-1.5 py-0.5 border ${cls || 'bg-muted text-muted-foreground border-border'}`}>{label}</span>;
}

function fmt(d) {
  if (!d) return null;
  try { return new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }
  catch { return d; }
}

function OrderCard({ order, onEdit }) {
  const po = PO_STATUS[order.po_status] || PO_STATUS.Pending;
  const ap = APPROVAL[order.approval_status];
  const vendor = order.vendor_name || order.target_store_name || '—';
  const hdNums = [
    order.finished_vendor_order_number && { label: 'Finished PO #', val: order.finished_vendor_order_number, date: order.finished_vendor_order_date },
    order.rough_vendor_order_number && { label: 'Rough PO #', val: order.rough_vendor_order_number, date: order.rough_vendor_order_date },
    order.finished_online_order_number && { label: 'Finished Online #', val: order.finished_online_order_number },
    order.rough_online_order_number && { label: 'Rough Online #', val: order.rough_online_order_number },
  ].filter(Boolean);

  return (
    <div className="border border-border rounded-lg p-2.5 bg-card">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Package className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <span className="font-mono text-xs truncate">{order.order_number || '—'}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Pill label={po.label} cls={po.cls} />
          {ap && <Pill label={ap.label} cls={ap.cls} />}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-2 gap-y-1 mt-2 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <Store className="w-3 h-3 text-muted-foreground shrink-0" />
          <span className="truncate" title={vendor}>{vendor}</span>
        </div>
        <div className="text-right font-semibold">
          {order.total_amount != null ? `$${Number(order.total_amount).toLocaleString(undefined, { maximumFractionDigits: 0 })}` : '—'}
        </div>
        {order.delivery_date && (
          <div className="flex items-center gap-1.5">
            <Truck className="w-3 h-3 text-muted-foreground shrink-0" />
            <span>Deliver {fmt(order.delivery_date)}</span>
          </div>
        )}
        {order.materials_arrived_date && (
          <div className="flex items-center gap-1.5 text-emerald-700">
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span>Arrived {fmt(order.materials_arrived_date)}</span>
          </div>
        )}
        {order.order_date && !order.materials_arrived_date && (
          <div className="flex items-center gap-1.5">
            <Clock className="w-3 h-3 text-muted-foreground shrink-0" />
            <span>Ordered {fmt(order.order_date)}</span>
          </div>
        )}
      </div>

      {hdNums.length > 0 && (
        <div className="mt-2 pt-2 border-t border-border/50 space-y-0.5">
          {hdNums.map((n, i) => (
            <div key={i} className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">{n.label}</span>
              <span className="font-mono">{n.val}{n.date ? ` · ${fmt(n.date)}` : ''}</span>
            </div>
          ))}
        </div>
      )}

      <div className="mt-2 flex justify-end">
        <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5" onClick={() => onEdit(order.id)}>
          <ExternalLink className="w-3 h-3" /> Edit PO
        </Button>
      </div>
    </div>
  );
}

export default function JobOrdersPanel({ orders }) {
  const navigate = useNavigate();
  if (!orders || orders.length === 0) {
    return (
      <div className="border border-dashed border-border rounded-lg p-3 text-center text-xs text-muted-foreground">
        No purchase order yet — create one from the PO Page.
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
        <Package className="w-3.5 h-3.5" /> Purchase Orders ({orders.length})
      </div>
      {orders.map(o => (
        <OrderCard key={o.id} order={o} onEdit={(id) => navigate(`/material-order-edit/${id}`)} />
      ))}
    </div>
  );
}