import React from 'react';
import { Package, CalendarX, Truck, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Card } from '@/components/ui/card';

export default function MaterialsPulse({ counts, activeMetric, onMetric }) {
  const tiles = [
    { id: 'mat_missing_eta', label: 'Online – No ETA', value: counts.missingEta, icon: CalendarX, color: 'bg-amber-50 text-amber-600' },
    { id: 'mat_awaiting', label: 'Awaiting Delivery', value: counts.awaiting, icon: Truck, color: 'bg-blue-50 text-blue-600' },
    { id: 'mat_overdue', label: 'ETA Overdue', value: counts.overdue, icon: AlertTriangle, color: 'bg-red-50 text-red-600' },
    { id: 'mat_delivered', label: 'All Delivered', value: counts.allDelivered, icon: CheckCircle2, color: 'bg-emerald-50 text-emerald-600' },
  ];
  return (
    <div>
      <div className="flex items-center gap-1.5 mb-2">
        <Package className="w-3.5 h-3.5 text-muted-foreground" />
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Materials Pulse</p>
        <span className="text-[11px] text-muted-foreground">· jobs with online materials</span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map(t => {
          const Icon = t.icon;
          const active = activeMetric === t.id;
          return (
            <button key={t.id} onClick={() => onMetric(active ? null : t.id)} className="text-left">
              <Card className={`p-3 h-full transition-all hover:shadow-md ${active ? 'ring-2 ring-primary border-primary/40' : ''}`}>
                <div className="flex items-center gap-2.5">
                  <div className={`p-2 rounded-lg ${t.color}`}><Icon className="w-4 h-4" /></div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-muted-foreground font-medium truncate">{t.label}</p>
                    <p className="text-xl font-bold leading-tight">{t.value}</p>
                  </div>
                </div>
              </Card>
            </button>
          );
        })}
      </div>
    </div>
  );
}