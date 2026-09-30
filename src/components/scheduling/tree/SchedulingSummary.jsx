import React from 'react';
import { CalendarClock, AlertTriangle, CheckCircle2, Clock, Users, CalendarDays } from 'lucide-react';
import { Card } from '@/components/ui/card';

export default function SchedulingSummary({ metrics, onMetric, activeMetric }) {
  const cards = [
    { id: 'active', label: 'Active Pipeline', value: metrics.active, icon: CalendarClock, color: 'bg-teal-50 text-teal-600' },
    { id: 'needs_action', label: 'Needs Action', value: metrics.needsAction, icon: Clock, color: 'bg-amber-50 text-amber-600' },
    { id: 'ready_to_schedule', label: 'Ready to Schedule', value: metrics.readyToSchedule, icon: CalendarDays, color: 'bg-blue-50 text-blue-600' },
    { id: 'conflicts', label: 'Conflicts', value: metrics.conflicts, icon: AlertTriangle, color: 'bg-red-50 text-red-600' },
    { id: 'unassigned_trades', label: 'Unassigned Trades', value: metrics.unassignedTrades, icon: Users, color: 'bg-purple-50 text-purple-600' },
    { id: 'starting_this_week', label: 'Starting This Week', value: metrics.startingThisWeek, icon: CheckCircle2, color: 'bg-emerald-50 text-emerald-600' },
  ];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      {cards.map(c => {
        const Icon = c.icon;
        const active = activeMetric === c.id;
        return (
          <button key={c.id} onClick={() => onMetric(active ? null : c.id)} className="text-left">
            <Card className={`p-3 h-full transition-all hover:shadow-md ${active ? 'ring-2 ring-primary border-primary/40' : ''}`}>
              <div className="flex items-center gap-2.5">
                <div className={`p-2 rounded-lg ${c.color}`}><Icon className="w-4 h-4" /></div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground font-medium truncate">{c.label}</p>
                  <p className="text-xl font-bold leading-tight">{c.value}</p>
                </div>
              </div>
            </Card>
          </button>
        );
      })}
    </div>
  );
}