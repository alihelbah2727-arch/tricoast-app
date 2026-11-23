import React from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CheckCircle2 } from 'lucide-react';

/**
 * Online-only fields for a single material: ETA, order date, order status,
 * and the last ETA-change reason. Rendered inside an expanded SendMaterialRow.
 */
export default function OnlineFieldsEditor({ material, onEta, onOrderDate, onOrderStatus, onMarkReceived }) {
  return (
    <div className="sm:col-span-4 rounded-md border border-blue-200 bg-blue-50/40 p-2.5">
      <p className="text-[11px] font-semibold text-blue-700 mb-2">Online order details</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <label className="text-xs text-muted-foreground mb-0.5 block">
            ETA Date {material.eta && <span className="text-amber-600">(change needs a reason)</span>}
          </label>
          <Input
            type="date"
            value={material.eta || ''}
            onChange={(e) => onEta(e.target.value)}
            className="h-8 text-sm"
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-0.5 block">Order Date</label>
          <Input
            type="date"
            value={material.online_order_date ? String(material.online_order_date).slice(0, 10) : ''}
            onChange={(e) => onOrderDate(e.target.value)}
            className="h-8 text-sm"
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-0.5 block">Order Status</label>
          <Select value={material.online_order_status || 'N/A'} onValueChange={onOrderStatus}>
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="N/A">N/A</SelectItem>
              <SelectItem value="Ordered">Ordered</SelectItem>
              <SelectItem value="Shipped">Shipped</SelectItem>
              <SelectItem value="Delivered">Delivered</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {material.eta_change_reason && (
        <p className="mt-2 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1 truncate">
          Last ETA change: {material.eta_change_reason}
        </p>
      )}
      {onMarkReceived && (
        material.received_on_site ? (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" /> Marked as received
          </p>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="mt-2 h-7 text-xs gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
            onClick={onMarkReceived}
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Mark as Received
          </Button>
        )
      )}
    </div>
  );
}