import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { ClipboardList, ArrowRight, CheckCircle2 } from 'lucide-react';
import { SALES_ONBOARDING_STEPS, OFFICE_ONBOARDING_STEPS } from './OnboardingTrackerPanel';

function getStepsForEmployee(emp) {
  return emp?.department === 'Sales' ? SALES_ONBOARDING_STEPS : OFFICE_ONBOARDING_STEPS;
}

function getProgress(emp) {
  const steps = getStepsForEmployee(emp);
  const done = steps.filter(s => emp?.onboarding_checklist?.[s.key]).length;
  return { done, total: steps.length, pct: Math.round((done / steps.length) * 100) };
}

export default function OnboardingStatusWidget() {
  const navigate = useNavigate();

  const { data: employees = [] } = useQuery({
    queryKey: ['employees'],
    queryFn: () => base44.entities.Employee.list(),
  });

  const pending = employees.filter(e => e.status === 'Pending Onboarding');
  const inProgress = pending.filter(e => {
    const { done } = getProgress(e);
    return done > 0;
  });
  const notStarted = pending.filter(e => {
    const { done } = getProgress(e);
    return done === 0;
  });

  if (pending.length === 0) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <ClipboardList className="w-5 h-5 text-amber-600" />
        <h2 className="text-lg font-semibold">Onboarding in Progress</h2>
        <span className="text-xs bg-amber-100 text-amber-700 font-semibold rounded-full px-2 py-0.5">{pending.length}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {pending.map(emp => {
          const { done, total, pct } = getProgress(emp);
          return (
            <div
              key={emp.id}
              className="bg-card border border-border rounded-xl p-4 space-y-3 hover:shadow-md transition-shadow cursor-pointer"
              onClick={() => navigate('/hr/staff')}
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 font-bold text-sm shrink-0">
                  {emp.full_name?.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-sm text-foreground truncate">{emp.full_name}</p>
                  <p className="text-xs text-muted-foreground">{emp.job_title || '—'}</p>
                </div>
                {pct === 100 && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Progress</span>
                  <span className={`font-semibold ${pct === 100 ? 'text-emerald-600' : 'text-amber-600'}`}>{done}/{total} steps</span>
                </div>
                <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${pct === 100 ? 'bg-emerald-500' : 'bg-amber-400'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-xs text-primary font-medium">
                <span>Open Tracker</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}