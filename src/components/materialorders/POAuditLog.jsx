import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatPersonName } from '@/lib/displayName';
import { base44 } from '@/api/base44Client';
import {
  History, ChevronDown, ChevronUp, Plus, Pencil, Trash2,
  ShieldCheck, ShieldX, Clock, AlertTriangle, CheckCircle2, Package
} from 'lucide-react';
const formatEst = (iso) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-US', {
      timeZone: 'America/Toronto',
      month: 'short', day: 'numeric', year: 'numeric',
      hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    });
  } catch { return iso; }
};

const ACTION_CONFIG = {
  created:                { icon: Plus,         color: 'text-emerald-600', bg: 'bg-emerald-50',  label: 'Created' },
  updated:                { icon: Pencil,       color: 'text-blue-600',   bg: 'bg-blue-50',     label: 'Updated' },
  status_changed:         { icon: Clock,        color: 'text-violet-600', bg: 'bg-violet-50',   label: 'Status Changed' },
  approval_requested:     { icon: Clock,        color: 'text-amber-600',  bg: 'bg-amber-50',    label: 'Approval Requested' },
  approved:               { icon: ShieldCheck,  color: 'text-emerald-600',bg: 'bg-emerald-50',  label: 'Approved' },
  rejected:               { icon: ShieldX,      color: 'text-red-600',    bg: 'bg-red-50',      label: 'Rejected' },
  credit_claim_initiated: { icon: AlertTriangle,color: 'text-amber-600',  bg: 'bg-amber-50',    label: 'Credit Claim' },
  credit_claim_resolved:  { icon: CheckCircle2, color: 'text-emerald-600',bg: 'bg-emerald-50',  label: 'Credit Resolved' },
  materials_added:        { icon: Plus,         color: 'text-blue-600',   bg: 'bg-blue-50',     label: 'Materials Added' },
  materials_removed:      { icon: Trash2,       color: 'text-red-600',    bg: 'bg-red-50',      label: 'Materials Removed' },
  materials_updated:      { icon: Package,      color: 'text-blue-600',   bg: 'bg-blue-50',     label: 'Materials Updated' },
};

const FIELD_LABELS = {
  po_status: 'PO Status', status: 'Status', approval_status: 'Approval Status',
  customer_name: 'Customer', customer_email: 'Email', customer_phone: 'Phone',
  customer_address: 'Address', delivery_date: 'Delivery Date', delivery_time: 'Delivery Time',
  buzz_code: 'Buzz Code', notes: 'Notes', total_amount: 'Total Amount',
  target_store_number: 'Target Store', materials_arrived_date: 'Materials Arrived',
  approval_notes: 'Approval Notes', credit_claim_status: 'Credit Claim Status',
  credit_claim_amount: 'Credit Amount', credit_claim_notes: 'Credit Notes',
  unit_price: 'Unit Price', material_allowance: 'Allowance', total_allowance: 'Total',
  quantity: 'Quantity', retail: 'Retail', price_per_unit_sold: 'Price Sold',
};

function formatVal(field, val) {
  if (val === null || val === undefined || val === '') return '—';
  if (['total_amount','credit_claim_amount','unit_price','material_allowance','total_allowance','retail','price_per_unit_sold'].includes(field)) return `$${Number(val).toFixed(2)}`;
  return String(val);
}

function LogEntry({ entry }) {
  const [expanded, setExpanded] = useState(false);
  const config = ACTION_CONFIG[entry.action] || ACTION_CONFIG.updated;
  const Icon = config.icon;

  let changes = null;
  if (entry.changes) {
    try { changes = JSON.parse(entry.changes); } catch {}
  }
  const isPriceChanges = Array.isArray(changes);
  const hasDetails = changes && (isPriceChanges ? changes.length > 0 : Object.keys(changes).length > 0);

  return (
    <div className="flex gap-3">
      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${config.bg}`}>
        <Icon className={`w-3.5 h-3.5 ${config.color}`} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-sm font-medium text-foreground">{entry.description}</span>
            <div className="text-xs text-muted-foreground mt-0.5">
              {formatPersonName(entry.actor_name) || entry.actor_email || 'System'}
              {' · '}
              {entry.created_date ? formatEst(entry.created_date) : ''}
            </div>
          </div>
          {hasDetails && (
            <button
              onClick={() => setExpanded(v => !v)}
              className="text-xs text-primary hover:underline shrink-0 flex items-center gap-0.5"
            >
              {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              {expanded ? 'Hide' : 'Details'}
            </button>
          )}
        </div>

        {expanded && changes && (
          isPriceChanges ? (
            <div className="mt-2 rounded-lg border border-border overflow-hidden text-xs">
              <table className="w-full">
                <thead>
                  <tr className="bg-muted/50">
                    <th className="text-left px-3 py-1.5 text-muted-foreground font-medium">Material</th>
                    <th className="text-left px-3 py-1.5 text-muted-foreground font-medium">Field</th>
                    <th className="text-left px-3 py-1.5 text-muted-foreground font-medium">Before</th>
                    <th className="text-left px-3 py-1.5 text-muted-foreground font-medium">After</th>
                  </tr>
                </thead>
                <tbody>
                  {changes.map((c, i) => (
                    <tr key={i} className="border-t border-border/50">
                      <td className="px-3 py-1.5 font-medium text-foreground">{c.material || '—'}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{FIELD_LABELS[c.field] || c.field}</td>
                      <td className="px-3 py-1.5 text-red-500 line-through">{formatVal(c.field, c.old)}</td>
                      <td className="px-3 py-1.5 text-emerald-600 font-medium">{formatVal(c.field, c.new)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-2 rounded-lg border border-border overflow-hidden text-xs">
              <table className="w-full">
                <thead>
                  <tr className="bg-muted/50">
                    <th className="text-left px-3 py-1.5 text-muted-foreground font-medium w-1/3">Field</th>
                    <th className="text-left px-3 py-1.5 text-muted-foreground font-medium w-1/3">Before</th>
                    <th className="text-left px-3 py-1.5 text-muted-foreground font-medium w-1/3">After</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(changes).map(([field, { old: oldVal, new: newVal }]) => (
                    <tr key={field} className="border-t border-border/50">
                      <td className="px-3 py-1.5 font-medium text-foreground">{FIELD_LABELS[field] || field}</td>
                      <td className="px-3 py-1.5 text-red-500 line-through">{formatVal(field, oldVal)}</td>
                      <td className="px-3 py-1.5 text-emerald-600 font-medium">{formatVal(field, newVal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </div>
  );
}

export default function POAuditLogPanel({ poId }) {
  const [open, setOpen] = useState(false);

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['poAuditLog', poId],
    queryFn: () => base44.entities.POAuditLog.filter({ po_id: poId }, '-created_date', 200),
    enabled: !!poId && open,
  });

  return (
    <div className="border rounded-xl overflow-hidden bg-white">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <History className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm font-semibold">PO Audit Log</span>
          {open && logs.length > 0 && (
            <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">{logs.length}</span>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="border-t px-5 py-4">
          {isLoading ? (
            <div className="flex justify-center py-6">
              <div className="w-5 h-5 border-2 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : logs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No audit entries yet</p>
          ) : (
            <div className="space-y-4">
              {logs.map(entry => (
                <LogEntry key={entry.id} entry={entry} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}