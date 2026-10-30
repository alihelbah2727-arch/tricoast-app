import React from 'react';
import { Link } from 'react-router-dom';
import { Layers, ExternalLink, Hammer, Package, CheckCircle2, AlertTriangle } from 'lucide-react';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import ManualRoughApprovalButton from './ManualRoughApprovalButton';

/**
 * Grouped add-on / AFS children for a parent PM job — mirrors the Purchasing
 * hub's JobOrdersPanel child grouping. Each child shows its quote number,
 * customer, add-on type badge, rough-material approval status, and online
 * material delivery progress, with a link to open the child quote.
 */
export default function PMChildAddOnsPanel({ childQuotes = [], roughLists = [], materialsByQuote = {} }) {
  if (childQuotes.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
        <Layers className="w-3.5 h-3.5" /> Add-On Jobs ({childQuotes.length})
      </div>
      {childQuotes.map((cq) => {
        const childRough = (roughLists || []).filter(r => r.quote_number === cq.quote_number);
        const roughNotApproved = childRough.length === 0 || !childRough.some(r => r.status === 'approved');
        const childMats = (materialsByQuote[cq.id] || []);
        const onlineMats = childMats.filter(m => m.source === 'Online');
        const delivered = onlineMats.filter(m => m.online_order_status === 'Delivered' || m.received_on_site).length;
        return (
          <div key={cq.id} className="border border-border rounded-lg p-2.5 bg-card ml-4 border-l-2 border-l-primary/40">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-xs truncate">{cq.quote_number || '—'}</span>
                <AddOnTypeBadge quote={cq} />
                <span className="text-xs font-medium truncate">{cq.customer_name}</span>
              </div>
              <Link to={`/quote/${cq.id}`} className="text-primary hover:underline shrink-0 inline-flex items-center gap-0.5 text-[11px]">
                <ExternalLink className="w-3 h-3" /> Open
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[11px] text-muted-foreground">
              {cq.renovation_type && <span>{cq.renovation_type}</span>}
              <span className="inline-flex items-center gap-1">
                <Hammer className="w-3 h-3" />
                {roughNotApproved
                  ? <span className="text-amber-700 font-medium">Rough not approved</span>
                  : <span className="text-emerald-700 font-medium">Rough approved</span>}
                {roughNotApproved && <ManualRoughApprovalButton quote={cq} compact />}
              </span>
              {onlineMats.length > 0 && (
                <span className={`inline-flex items-center gap-1 ${delivered === onlineMats.length ? 'text-emerald-700' : 'text-amber-700'}`}>
                  <Package className="w-3 h-3" /> {delivered}/{onlineMats.length} delivered
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}