import React from 'react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Truck, ChevronDown } from 'lucide-react';
import usePersistentToggle from '@/lib/usePersistentToggle';

const SOURCE_OPTIONS = ['N/A', 'Stock', 'Online'];

/**
 * After a PO has been sent to the vendor, purchasing can come back and enter / update
 * the ETA for each already-sent material. Materials that are not yet marked Online
 * get a source selector so purchasing can flip them to Online and then set the ETA.
 * Persistence (and the "reason required when changing an existing ETA" flow) is
 * handled by the parent's useMaterialSourceUpdates.
 */
export default function SentOnlineEtaCard({ materials, onEtaChange, onSourceChange }) {
  // Open automatically when an online material is still missing its ETA,
  // otherwise remember whatever the user last chose.
  const needsAttention = (materials || []).some((m) => m.source === 'Online' && !m.eta);
  const [open, setOpen] = usePersistentToggle('material-order-sent-etas', needsAttention);

  if (!materials || materials.length === 0) return null;

  return (
    <Card className="px-4 py-2.5 mt-3">
      <button onClick={() => setOpen((v) => !v)} className="w-full flex items-center justify-between gap-2 text-left">
        <span className="flex items-center gap-2">
          <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? '' : '-rotate-90'}`} />
          <Truck className="w-4 h-4 text-blue-600" />
          <span className="text-sm font-semibold">Sent materials — online ETAs</span>
          <span className="text-xs text-muted-foreground">{materials.length}</span>
        </span>
      </button>
      <p className={`text-xs text-muted-foreground ${open ? 'mt-1 mb-2' : 'hidden'}`}>
        Set a sent material's source to Online to enter its ETA. Changing an existing ETA requires a reason.
      </p>
      <div className={`space-y-2 ${open ? 'mt-2' : 'hidden'}`}>
        {materials.map((m) => {
          const isOnline = m.source === 'Online';
          return (
            <div
              key={m.id}
              className={`flex items-center justify-between gap-4 p-3 rounded-lg border ${
                isOnline ? 'border-blue-100 bg-blue-50/40' : 'border-border bg-muted/30'
              }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{m.material}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {m.sku || 'No SKU'}{m.po_sent_to ? ` · Sent to ${m.po_sent_to}` : ''}
                </p>
              </div>
              <div className="shrink-0 flex items-center gap-3">
                <div className="w-28">
                  <label className="text-xs text-muted-foreground mb-0.5 block">Source</label>
                  <select
                    value={m.source || 'N/A'}
                    onChange={(e) => onSourceChange && onSourceChange(m.id, e.target.value)}
                    className="h-8 text-sm w-full rounded-md border border-input bg-background px-2"
                  >
                    {SOURCE_OPTIONS.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="w-44">
                  <label className="text-xs text-muted-foreground mb-0.5 block">
                    ETA Date {!m.eta && isOnline && <span className="text-red-600">(missing)</span>}
                  </label>
                  <Input
                    type="date"
                    value={m.eta || ''}
                    disabled={!isOnline}
                    onChange={(e) => onEtaChange(m.id, e.target.value)}
                    className="h-8 text-sm"
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}