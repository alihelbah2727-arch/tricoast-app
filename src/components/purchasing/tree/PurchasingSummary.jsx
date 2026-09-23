import React from 'react';
import { CalendarClock, AlertTriangle, ClipboardCheck, FileCheck, PackageX, Truck } from 'lucide-react';

// Compact operational metrics at the top of the Purchasing Hub.
// Each metric filters the tree when clicked (via onMetric).
export default function PurchasingSummary({ metrics, onMetric }) {
  const items = [
    { key: 'starting_6w', label: 'Starting within 6 weeks', value: metrics.starting6w, icon: CalendarClock, tone: 'blue', filter: 'starting_6w' },
    { key: 'not_ready', label: 'Not purchasing-ready', value: metrics.notReady, icon: AlertTriangle, tone: 'amber', filter: 'not_ready' },
    { key: 'overdue_tasks', label: 'Overdue checklist items', value: metrics.overdueTasks, icon: ClipboardCheck, tone: 'red', filter: 'overdue_tasks' },
    { key: 'pending_approval', label: 'POs awaiting approval', value: metrics.pendingApproval, icon: FileCheck, tone: 'purple', filter: 'pending_approval' },
    { key: 'materials_at_risk', label: 'Materials at risk', value: metrics.materialsAtRisk, icon: PackageX, tone: 'orange', filter: 'materials_at_risk' },
    { key: 'deliveries_this_week', label: 'Deliveries due this week', value: metrics.deliveriesThisWeek, icon: Truck, tone: 'teal', filter: 'deliveries_this_week' },
  ];
  const toneClasses = {
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    red: 'bg-red-50 text-red-700 border-red-200',
    purple: 'bg-purple-50 text-purple-700 border-purple-200',
    orange: 'bg-orange-50 text-orange-700 border-orange-200',
    teal: 'bg-teal-50 text-teal-700 border-teal-200',
  };
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
      {items.map(it => {
        const Icon = it.icon;
        const active = metrics.activeMetric === it.filter;
        return (
          <button
            key={it.key}
            onClick={() => onMetric(active ? null : it.filter)}
            className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-all ${toneClasses[it.tone]} ${active ? 'ring-2 ring-offset-1 ring-primary' : 'hover:shadow-sm'}`}
          >
            <Icon className="w-4 h-4 shrink-0 opacity-80" />
            <div className="min-w-0">
              <div className="text-xl font-bold leading-none">{it.value}</div>
              <div className="text-[11px] opacity-80 leading-tight mt-0.5 truncate">{it.label}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}