import React from 'react';

const DESC_FIELD = {
  Labour: 'labour_description',
  Plumbing: 'plumbing_description',
  Electrical: 'electrical_description',
  HVAC: 'hvac_description',
};

/** The scope items a trade installs on this job. */
export default function TradeScopeItems({ trade, items }) {
  if (!items || items.length === 0) {
    return <p className="text-sm text-muted-foreground italic">No scope items for this trade.</p>;
  }
  const descField = DESC_FIELD[trade] || 'labour_description';
  return (
    <div className="space-y-2">
      {items.map((item, i) => {
        const desc = item[descField] || item.description || item.scope_description;
        return (
          <div key={item.id || i} className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              {desc && <p className="text-sm text-foreground leading-relaxed">{desc}</p>}
              {item.contractor_notes && (
                <div className="mt-1 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-800">
                  <span className="font-semibold">Notes: </span>{item.contractor_notes}
                </div>
              )}
            </div>
            {item.quantity > 1 && <span className="text-xs text-muted-foreground shrink-0">Qty: {item.quantity}</span>}
          </div>
        );
      })}
    </div>
  );
}