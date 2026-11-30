import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { History, ChevronDown, ChevronUp, Plus, Pencil, Trash2 } from 'lucide-react';
import { format } from 'date-fns';
import { formatPersonName } from '@/lib/displayName';

const ACTION_CONFIG = {
  created: { icon: Plus, color: 'text-emerald-600', bg: 'bg-emerald-50', label: 'Added' },
  updated: { icon: Pencil, color: 'text-blue-600', bg: 'bg-blue-50', label: 'Updated' },
  deleted: { icon: Trash2, color: 'text-red-600', bg: 'bg-red-50', label: 'Removed' },
};

const FIELD_LABELS = {
  material: 'Material', sku: 'SKU', store: 'Store', source: 'Source', eta: 'ETA',
  quantity: 'Quantity', unit_price: 'Unit Price', material_allowance: 'Allowance',
  retail: 'Retail', price_per_unit_sold: 'Price/Unit Sold', total_allowance: 'Total',
  description: 'Description', vendor_name: 'Vendor',
};

function formatVal(field, val) {
  if (val === null || val === undefined || val === '') return '—';
  if (['unit_price', 'material_allowance', 'retail', 'price_per_unit_sold', 'total_allowance'].includes(field)) {
    return `$${Number(val).toFixed(2)}`;
  }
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
              {formatPersonName(entry.actor_name) || entry.actor_email}
              {' · '}
              {entry.created_date ? format(new Date(entry.created_date), 'MMM d, yyyy h:mm a') : ''}
            </div>
          </div>
          {changes && Object.keys(changes).length > 0 && (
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
        )}
      </div>
    </div>
  );
}

export default function MaterialOrderHistory({ quoteId }) {
  const [open, setOpen] = useState(false);

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['materialHistory', quoteId],
    queryFn: () => base44.entities.MaterialLineItemLog.filter({ quote_id: quoteId }, '-created_date', 100),
    enabled: !!quoteId,
  });

  return (
    <div className="mt-6 border rounded-xl overflow-hidden bg-white">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <History className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm font-semibold">Change History</span>
          {logs.length > 0 && (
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
            <p className="text-sm text-muted-foreground text-center py-4">No changes recorded yet</p>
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