import React from 'react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Truck } from 'lucide-react';

/**
 * After a PO has been sent to the vendor, purchasing can come back and enter / update
 * the ETA for each Online-sourced material. Persistence (and the "reason required when
 * changing an existing ETA" flow) is handled by the parent's useMaterialSourceUpdates.
 */
export default function SentOnlineEtaCard({ materials, onEtaChange }) {
  const online = materials.filter((m) => m.source === 'Online');
  if (online.length === 0) return null;

  return (
    <Card className="p-4 mt-4">
      <div className="flex items-center gap-2 mb-1">
        <Truck className="w-4 h-4 text-blue-600" />
        <h4 className="text-sm font-semibold">Sent Materials — Online ETAs</h4>
      </div>
      <p className="text-xs text-muted-foreground mb-3">
        Enter the vendor's ETA for materials already sent. Changing an existing ETA requires a reason.
      </p>
      <div className="space-y-2">
        {online.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-4 p-3 rounded-lg border border-blue-100 bg-blue-50/40">
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{m.material}</p>
              <p className="text-xs text-muted-foreground truncate">
                {m.sku || 'No SKU'}{m.po_sent_to ? ` · Sent to ${m.po_sent_to}` : ''}
              </p>
            </div>
            <div className="shrink-0 w-44">
              <label className="text-xs text-muted-foreground mb-0.5 block">
                ETA Date {!m.eta && <span className="text-red-600">(missing)</span>}
              </label>
              <Input
                type="date"
                value={m.eta || ''}
                onChange={(e) => onEtaChange(m.id, e.target.value)}
                className="h-8 text-sm"
              />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}