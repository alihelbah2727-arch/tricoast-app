import React, { useMemo } from 'react';

/**
 * Per-scheduler breakdown for the Scheduling role. Each sold job is owned by
 * the scheduler who first called the customer (called_customer_by); jobs not
 * yet called by anyone fall into an "Unassigned" team backlog. For each owner
 * we show their completion metrics so management can compare who's keeping up.
 */
function deriveHealth(metrics) {
  if (metrics.some(m => m.tone === 'bad' && Number(m.value) > 0)) return { health: 'behind', label: 'Behind' };
  if (metrics.some(m => m.tone === 'warn' && Number(m.value) > 0)) return { health: 'attention', label: 'Needs attention' };
  return { health: 'on-track', label: 'On track' };
}

const HEALTH_STYLES = {
  'on-track': 'bg-emerald-100 text-emerald-700 border-emerald-200',
  attention: 'bg-amber-100 text-amber-700 border-amber-200',
  behind: 'bg-red-100 text-red-700 border-red-200',
};

const CHIP = {
  good: 'border-emerald-200 bg-emerald-50/40 text-emerald-700',
  warn: 'border-amber-200 bg-amber-50/40 text-amber-700',
  bad: 'border-red-200 bg-red-50/40 text-red-700',
  neutral: 'border-slate-200 bg-white text-foreground',
};

export default function SchedulerBreakdown({ soldQuotes, nameByEmail }) {
  const resolveName = (email) => {
    if (!email) return '';
    return nameByEmail[email.toLowerCase()] || email;
  };

  const groups = useMemo(() => {
    const map = {}; // ownerKey -> { name, jobs: [] }
    const unassigned = { name: 'Unassigned (team backlog)', jobs: [] };
    soldQuotes.forEach(q => {
      const owner = (q.called_customer_by || '').toLowerCase();
      if (!owner) { unassigned.jobs.push(q); return; }
      if (!map[owner]) map[owner] = { name: resolveName(q.called_customer_by), jobs: [] };
      map[owner].jobs.push(q);
    });
    const owners = Object.values(map).sort((a, b) => b.jobs.length - a.jobs.length);
    if (unassigned.jobs.length) owners.push(unassigned);
    return owners;
  }, [soldQuotes, nameByEmail]);

  if (!groups.length) {
    return <p className="text-sm text-muted-foreground">No sold jobs to attribute yet.</p>;
  }

  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Per-scheduler accountability</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {groups.map(g => {
          const jobs = g.jobs;
          const total = jobs.length;
          const tentativeDone = jobs.filter(q => q.called_tentative_start).length;
          const confirmedDone = jobs.filter(q => q.called_confirmed_start).length;
          const acceptanceDone = jobs.filter(q => q.contractor_acceptance_verified).length;
          const unsentScopes = jobs.filter(q => {
            const assigned = Object.keys(q.trade_contractors || {}).length;
            const sent = (q.scope_sent_trades || []).length;
            return assigned > 0 && sent < assigned;
          }).length;
          const scopeChanges = jobs.filter(q => q.scope_change_for_scheduling).length;
          const isBacklog = g.name.startsWith('Unassigned');
          const metrics = isBacklog
            ? [
                { key: 'total', label: 'Jobs Not Called', value: total, tone: total > 0 ? 'bad' : 'good' },
              ]
            : [
                { key: 'total', label: 'Jobs Owned', value: total, tone: 'neutral' },
                { key: 'tentative', label: 'Tentative Pending', value: total - tentativeDone, tone: (total - tentativeDone) > 0 ? 'warn' : 'good' },
                { key: 'confirmed', label: 'Confirmed Pending', value: total - confirmedDone, tone: (total - confirmedDone) > 0 ? 'warn' : 'good' },
                { key: 'acceptance', label: 'Acceptance Pending', value: total - acceptanceDone, tone: (total - acceptanceDone) > 0 ? 'warn' : 'good' },
                { key: 'unsent', label: 'Unsent Scopes', value: unsentScopes, tone: unsentScopes > 0 ? 'bad' : 'good' },
                { key: 'scopeChanges', label: 'Scope Change Flags', value: scopeChanges, tone: scopeChanges > 0 ? 'warn' : 'good' },
              ];
          const { health, label } = deriveHealth(metrics);
          return (
            <div key={g.name} className={`rounded-lg border p-4 ${isBacklog ? 'border-dashed border-slate-300 bg-slate-50/50' : 'border-slate-200 bg-white'}`}>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-semibold text-foreground truncate">{g.name}</h4>
                {!isBacklog && (
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${HEALTH_STYLES[health]}`}>{label}</span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {metrics.map(m => (
                  <div key={m.key} className={`rounded-md border px-2.5 py-2 ${CHIP[m.tone] || CHIP.neutral}`}>
                    <p className="text-[10px] font-medium leading-tight opacity-80">{m.label}</p>
                    <p className="text-lg font-bold tabular-nums leading-tight mt-0.5">{m.value}</p>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}