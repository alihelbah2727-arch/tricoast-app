import React from 'react';
import { format } from 'date-fns';
import { GitCompareArrows, X, Check, Minus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import StatusPill from '@/components/StatusPill';
import { getAssignedContractors } from '@/lib/schedulingCascade';

const fmtDate = (d) => d ? format(new Date((String(d).includes('T') ? d : d + 'T12:00:00')), 'MMM d, yyyy') : '—';
const money = (n) => (typeof n === 'number' && n ? `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : '—');

function tradeUniverse(q) {
  const tc = q.trade_contractors || {};
  const ts = q.trade_start_dates || {};
  const set = new Set([...Object.keys(tc), ...Object.keys(ts)]);
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function tradeValue(q, trade) {
  const contractor = (q.trade_contractors || {})[trade] || '';
  const start = (q.trade_start_dates || {})[trade];
  const d = typeof start === 'object' ? start?.date : start;
  return { contractor, startDate: d || '' };
}

function Row({ label, a, b, mono, dim }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-1.5 border-b last:border-0">
      <div className={`text-xs text-right ${dim ? 'text-muted-foreground/70' : 'text-foreground'} ${mono ? 'font-mono' : ''}`}>{a || '—'}</div>
      <div className="text-[10px] text-muted-foreground text-center px-1 uppercase tracking-wide whitespace-nowrap">{label}</div>
      <div className={`text-xs ${dim ? 'text-muted-foreground/70' : 'text-foreground'} ${mono ? 'font-mono' : ''}`}>{b || '—'}</div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1 px-1">{title}</div>
      <div className="border border-border rounded-lg bg-card overflow-hidden">
        {children}
      </div>
    </div>
  );
}

export default function SideBySideCompare({ primary, secondary, onClear }) {
  const a = primary, b = secondary;
  const trades = tradeUniverse(a).concat(tradeUniverse(b).filter(t => !tradeUniverse(a).includes(t)));
  const aTrades = tradeUniverse(a).length;
  const bTrades = tradeUniverse(b).length;
  const aAssigned = getAssignedContractors(a).length;
  const bAssigned = getAssignedContractors(b).length;

  return (
    <Card className="p-3 border-primary/30">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 text-primary">
          <GitCompareArrows className="w-4 h-4" />
          <span className="text-sm font-semibold">Side-by-side compare</span>
        </div>
        <Button size="sm" variant="ghost" onClick={onClear} className="h-7 px-2 text-xs">
          <X className="w-3.5 h-3.5" /> Clear
        </Button>
      </div>

      {/* Headers */}
      <div className="grid grid-cols-2 gap-2 mb-2">
        {[
          { q: a, label: 'Selected' },
          { q: b, label: 'Pinned' },
        ].map(({ q, label }) => (
          <div key={label} className="border border-border rounded-lg bg-card p-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
              <span className="font-mono text-[11px] font-bold text-primary">{q.quote_number}</span>
              <StatusPill status={q.status} />
            </div>
            <div className="text-xs font-semibold truncate mt-0.5">{q.customer_name}</div>
            <div className="text-[10px] text-muted-foreground truncate">{q.renovation_type || '—'}{q.customer_address ? ` · ${q.customer_address}` : ''}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Section title="Costs">
          <Row label="Total" a={money(a.total)} b={money(b.total)} />
          <Row label="Service" a={money(a.service_total)} b={money(b.service_total)} />
          <Row label="Material" a={money(a.material_total)} b={money(b.material_total)} />
          <Row label="Markup" a={money(a.materials_markup)} b={money(b.materials_markup)} />
          <Row label="Subtotal" a={money(a.subtotal)} b={money(b.subtotal)} />
          <Row label="Mgmt fee" a={money(a.management_fee)} b={money(b.management_fee)} dim />
          <Row label="Tax" a={money(a.tax_amount)} b={money(b.tax_amount)} dim />
        </Section>

        <Section title="Dates">
          <Row label="Sold" a={fmtDate(a.sold_date)} b={fmtDate(b.sold_date)} />
          <Row label="Site visit" a={fmtDate(a.site_visit_date)} b={fmtDate(b.site_visit_date)} />
          <Row label="Delivery" a={fmtDate(a.customer_delivery_date)} b={fmtDate(b.customer_delivery_date)} />
          <Row label="Job start" a={fmtDate(a.job_start_date)} b={fmtDate(b.job_start_date)} />
        </Section>

        <Section title="Trade coverage">
          <Row label="Trades" a={`${aTrades}`} b={`${bTrades}`} />
          <Row label="Assigned" a={`${aAssigned}/${aTrades}`} b={`${bAssigned}/${bTrades}`} />
          <div className="px-2 py-1.5 space-y-1 max-h-40 overflow-y-auto">
            {trades.length === 0 ? (
              <p className="text-[10px] text-muted-foreground italic py-1">No trades defined</p>
            ) : trades.map(t => {
              const av = tradeValue(a, t);
              const bv = tradeValue(b, t);
              const aHas = !!av.contractor || !!av.startDate;
              const bHas = !!bv.contractor || !!bv.startDate;
              return (
                <div key={t} className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 text-[10px] py-0.5 border-b last:border-0">
                  <div className="flex items-center gap-1 min-w-0">
                    {aHas ? <Check className="w-3 h-3 text-emerald-500 shrink-0" /> : <Minus className="w-3 h-3 text-muted-foreground/50 shrink-0" />}
                    <span className="truncate" title={av.contractor}>{av.contractor || (av.startDate ? 'date only' : '—')}</span>
                  </div>
                  <div className="text-center text-muted-foreground font-medium px-1 truncate" title={t}>{t}</div>
                  <div className="flex items-center gap-1 min-w-0 justify-end">
                    <span className="truncate" title={bv.contractor}>{bv.contractor || (bv.startDate ? 'date only' : '—')}</span>
                    {bHas ? <Check className="w-3 h-3 text-emerald-500 shrink-0" /> : <Minus className="w-3 h-3 text-muted-foreground/50 shrink-0" />}
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      </div>
    </Card>
  );
}