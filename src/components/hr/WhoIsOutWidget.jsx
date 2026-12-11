import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Plane, CalendarDays, Users } from 'lucide-react';
import { format } from 'date-fns';
import { formatDateRange, getLeaveDays, LEAVE_TYPE_COLORS } from '@/lib/timeOffUtils';

export default function WhoIsOutWidget() {
  // Both lists are read already narrowed to their date window: leave that covers
  // today, and the next five leaves still to come.
  const today = format(new Date(), 'yyyy-MM-dd');

  const { data: active = [], isLoading } = useQuery({
    queryKey: ['timeOff-all', 'active', today],
    queryFn: () => base44.entities.TimeOffRecord.filter({
      status: { $nin: ['Cancelled', 'Completed'] },
      start_date: { $lte: today },
      end_date: { $gte: today },
    }),
  });

  const { data: upcoming = [] } = useQuery({
    queryKey: ['timeOff-all', 'upcoming', today],
    queryFn: () => base44.entities.TimeOffRecord
      .filter(
        { status: { $ne: 'Cancelled' }, start_date: { $gt: today } },
        { sort: 'start_date', limit: 5 },
      )
      .then(page => (Array.isArray(page) ? page : page?.items) || []),
  });

  if (isLoading) {
    return (
      <Card>
        <div className="flex items-center gap-2 mb-3">
          <Plane className="w-5 h-5 text-amber-600" />
          <h2 className="text-lg font-semibold">Who's Out</h2>
        </div>
        <div className="text-sm text-muted-foreground py-4 text-center">Loading...</div>
      </Card>
    );
  }

  if (active.length === 0 && upcoming.length === 0) {
    return (
      <Card>
        <div className="flex items-center gap-2 mb-3">
          <Plane className="w-5 h-5 text-amber-600" />
          <h2 className="text-lg font-semibold">Who's Out</h2>
        </div>
        <div className="flex items-center gap-3 text-sm text-muted-foreground py-2">
          <Users className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>Everyone is available — no active or upcoming leave.</span>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <div className="flex items-center gap-2 mb-3">
        <Plane className="w-5 h-5 text-amber-600" />
        <h2 className="text-lg font-semibold">Who's Out</h2>
        {(active.length > 0) && (
          <span className="ml-auto text-xs font-medium bg-amber-100 text-amber-700 rounded-full px-2.5 py-1">
            {active.length} on leave
          </span>
        )}
      </div>

      {active.length > 0 && (
        <div className="space-y-2 mb-4">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Currently Out</p>
          {active.map(rec => (
            <div key={rec.id} className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 font-bold text-xs shrink-0">
                {rec.employee_name?.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{rec.employee_name}</p>
                <p className="text-xs text-muted-foreground">
                  <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium border mr-1.5 ${LEAVE_TYPE_COLORS[rec.leave_type] || ''}`}>
                    {rec.leave_type}
                  </span>
                  Returns {formatDateRange(rec.start_date, rec.end_date).split('–').pop()?.trim()}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {upcoming.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1">
            <CalendarDays className="w-3.5 h-3.5" /> Upcoming
          </p>
          {upcoming.map(rec => (
            <div key={rec.id} className="flex items-center gap-3 bg-blue-50 border border-blue-200 rounded-lg p-2.5">
              <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-bold text-xs shrink-0">
                {rec.employee_name?.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{rec.employee_name}</p>
                <p className="text-xs text-muted-foreground">
                  <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium border mr-1.5 ${LEAVE_TYPE_COLORS[rec.leave_type] || ''}`}>
                    {rec.leave_type}
                  </span>
                  {formatDateRange(rec.start_date, rec.end_date)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function Card({ children }) {
  return (
    <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
      {children}
    </div>
  );
}