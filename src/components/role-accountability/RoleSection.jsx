import React from 'react';
import { Card } from '@/components/ui/card';

const TONE_STYLES = {
  good: { card: 'border-emerald-200 bg-emerald-50/40', dot: 'bg-emerald-500', value: 'text-emerald-700' },
  warn: { card: 'border-amber-200 bg-amber-50/40', dot: 'bg-amber-500', value: 'text-amber-700' },
  bad: { card: 'border-red-200 bg-red-50/40', dot: 'bg-red-500', value: 'text-red-700' },
  neutral: { card: 'border-slate-200 bg-white', dot: 'bg-slate-300', value: 'text-foreground' },
};

const HEALTH_STYLES = {
  'on-track': 'bg-emerald-100 text-emerald-700 border-emerald-200',
  attention: 'bg-amber-100 text-amber-700 border-amber-200',
  behind: 'bg-red-100 text-red-700 border-red-200',
};

/**
 * A single role's accountability block: a header with the role name, active
 * user count and an overall health pill, followed by a grid of metric cards.
 * Each metric carries a tone (good / warn / bad / neutral) so management can
 * scan for roles falling behind at a glance.
 */
export default function RoleSection({ title, icon: Icon, accent, userCount, health, healthLabel, flags, metrics, onDrilldown, children }) {
  const flagCount = (flags || []).length;
  return (
    <Card className="overflow-hidden">
      <div className={`px-5 py-4 flex items-center justify-between gap-3 ${accent || 'bg-muted/40'}`}>
        <div className="flex items-center gap-3">
          {Icon && (
            <div className="p-2 rounded-lg bg-white/80 ring-1 ring-black/5">
              <Icon className="w-5 h-5 text-foreground" />
            </div>
          )}
          <div>
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            <p className="text-xs text-foreground/70">{userCount} active {userCount === 1 ? 'user' : 'users'}</p>
          </div>
        </div>
        {health && (
          <div className="text-right">
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${HEALTH_STYLES[health]}`}>
              {healthLabel}{flagCount > 0 ? ` · ${flagCount}` : ''}
            </span>
          </div>
        )}
      </div>
      {flagCount > 0 && (
        <div className="px-5 pt-3 flex flex-wrap gap-1.5">
          {(flags || []).map((f, i) => (
            <span
              key={`${f.key}-${i}`}
              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                f.tone === 'bad'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-amber-50 border-amber-200 text-amber-700'
              }`}
              title={`${f.label}: ${f.value}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${f.tone === 'bad' ? 'bg-red-500' : 'bg-amber-500'}`} />
              {f.label} <span className="tabular-nums opacity-80">({f.value})</span>
            </span>
          ))}
        </div>
      )}
      <div className="p-5 space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {metrics.map((m) => {
            const tone = TONE_STYLES[m.tone] || TONE_STYLES.neutral;
            const hasDrilldown = m.drilldown && m.drilldown.length > 0 && onDrilldown;
            const Tag = hasDrilldown ? 'button' : 'div';
            return (
              <Tag
                key={m.key}
                type={hasDrilldown ? 'button' : undefined}
                onClick={hasDrilldown ? () => onDrilldown(m.label, m.type, m.drilldown) : undefined}
                className={`rounded-lg border p-3.5 text-left transition-all ${tone.card} ${hasDrilldown ? 'cursor-pointer hover:ring-2 hover:ring-foreground/10 hover:shadow-sm' : ''}`}
              >
                <div className="flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
                  <p className="text-xs text-muted-foreground font-medium leading-tight">{m.label}</p>
                </div>
                <p className={`text-2xl font-bold mt-1.5 tabular-nums ${tone.value}`}>{m.value}</p>
                {m.sub && <p className="text-[11px] text-muted-foreground mt-1 leading-tight">{m.sub}</p>}
              </Tag>
            );
          })}
        </div>
        {children}
      </div>
    </Card>
  );
}