import React from 'react';
import { Package, ExternalLink, CheckCircle2, Clock, Truck, Store, GitBranch } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import { splitChildOrders } from '@/lib/purchasingAfsMaterials';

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

function OrderCard({ order, onEdit, indent = false, badgeQuote }) {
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
    <div className={`border border-border rounded-lg p-2.5 bg-card ${indent ? 'ml-4 border-l-2 border-l-primary/40' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Package className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <span className="font-mono text-xs truncate">{order.order_number || '—'}</span>
          {badgeQuote && <AddOnTypeBadge quote={badgeQuote} />}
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
          <ExternalLink className="w-3.5 h-3.5" /> Edit PO
        </Button>
      </div>
    </div>
  );
}

export default function JobOrdersPanel({ orders, onEdit, childOrders = [], childQuoteByOrder = {} }) {
  // AFS add-on POs are not purchase orders of their own any more: their
  // materials live in the parent job's material list, so only the other add-on
  // POs are listed here.
  const { afsOrders, otherChildOrders } = splitChildOrders(childOrders, childQuoteByOrder);
  childOrders = otherChildOrders;
  const hasParent = orders && orders.length > 0;
  const hasChildren = childOrders && childOrders.length > 0;

  const afsNote = afsOrders.length > 0 && (
    <div className="flex items-start gap-2 border border-purple-200 bg-purple-50/60 rounded-lg px-3 py-2">
      <GitBranch className="w-3.5 h-3.5 text-purple-600 shrink-0 mt-0.5" />
      <span className="text-[11px] text-purple-800">
        {afsOrders.length} AFS change order{afsOrders.length !== 1 ? 's' : ''} folded into this job — the materials are
        listed in Job Materials, not as a separate purchase order.
      </span>
    </div>
  );

  if (!hasParent && !hasChildren) {
    return (
      <div className="space-y-2">
        {afsNote}
        <div className="border border-dashed border-border rounded-lg p-3 text-center text-xs text-muted-foreground">
          No purchase order yet — create one from the PO Page.
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {afsNote}
      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
        <Package className="w-3.5 h-3.5" /> Purchase Orders ({(orders?.length || 0) + (childOrders?.length || 0)})
        {childOrders.length > 0 && (
          <span className="text-[10px] normal-case tracking-normal text-muted-foreground/80">
            · {childOrders.length} add-on
          </span>
        )}
      </div>
      {(orders || []).map((o) => (
        <div key={o.id} className="space-y-2">
          <OrderCard order={o} onEdit={onEdit} />
          {(childOrders || []).map((co) => {
            // Group every child PO beneath its matched parent PO when the link is set;
            // otherwise (parent has no explicit link yet) nest all children under the
            // single parent PO so the add-on still surfaces inside the parent job.
            const belongs = co.parent_material_order_id
              ? co.parent_material_order_id === o.id
              : orders.length === 1;
            if (!belongs) return null;
            return (
              <OrderCard
                key={co.id}
                order={co}
                onEdit={onEdit}
                indent
                badgeQuote={childQuoteByOrder[co.id]}
              />
            );
          })}
        </div>
      ))}
      {/* Child POs whose parent PO isn't in this job's order set (e.g. parent has no PO yet) */}
      {!hasParent && hasChildren && (childOrders || []).map((co) => (
        <OrderCard key={co.id} order={co} onEdit={onEdit} indent badgeQuote={childQuoteByOrder[co.id]} />
      ))}
    </div>
  );
}