import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TrendingDown, TrendingUp, AlertOctagon, MapPin, Store } from 'lucide-react';
import { getDisplayRegion } from '@/lib/regionUtils';
import { formatPersonName } from '@/lib/displayName';

const SOLD_SET = new Set(['Sold', 'Sold Paid in Full']);
const LOST_SET = new Set(['Lost', 'No Opportunity', 'Cancelled']);
const OPEN_SET = new Set(['New', 'In Progress', 'On Hold', 'Pending']);

const fmtMoney = n => (n || 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
const fmtPct = (n, dec = 0) => (n == null ? '—' : `${(n * 100).toFixed(dec)}%`);

// Cell color: normalized intensity (0..1) tinted toward the given hue
function heatStyle(intensity, h = 18, s = 90, l = 54) {
  const a = Math.min(1, Math.max(0.06, intensity));
  return { backgroundColor: `hsl(${h} ${s}% ${l}% / ${Math.round(a * 100)}%)` };
}

export default function RegionDashboard({ leads = [], quotes = [], salesReps = [] }) {
  const [storeSort, setStoreSort] = useState('soldValue');
  const [storeDir, setStoreDir] = useState('desc');
  const [repFilter, setRepFilter] = useState('all');

  // Map lead id -> region, store for joining quotes back to a territory
  const leadGeo = useMemo(() => {
    const m = {};
    leads.forEach(l => { if (l.id) m[l.id] = { region: l.region, store: l.store_number }; });
    return m;
  }, [leads]);

  const leadsScoped = useMemo(
    () => repFilter === 'all' ? leads : leads.filter(l => l.assigned_to_email === repFilter),
    [leads, repFilter]
  );

  // Quote territory: prefer quote.region, fall back to joined lead region
  const quoteTerritory = (q) => {
    let region = q.region;
    let store = q.store_number;
    if ((!region || !store) && q.lead_id && leadGeo[q.lead_id]) {
      region = region || leadGeo[q.lead_id].region;
      store = store || leadGeo[q.lead_id].store;
    }
    return { region, store };
  };

  const buildStats = (bucketLeads) => {
    const total = bucketLeads.length;
    const sold = bucketLeads.filter(l => SOLD_SET.has(l.status)).length;
    const lost = bucketLeads.filter(l => LOST_SET.has(l.status)).length;
    const open = bucketLeads.filter(l => OPEN_SET.has(l.status)).length;
    const decided = sold + lost;
    const winRate = decided > 0 ? sold / decided : null;
    const noOpp = bucketLeads.filter(l => l.status === 'No Opportunity').length;
    const validLeads = total - noOpp;
    const conv = validLeads > 0 ? sold / validLeads : 0;
    return { total, sold, lost, open, decided, winRate, conv };
  };

  const quoteValue = (qs, kind) =>
    qs.filter(q => kind === 'sold' ? SOLD_SET.has(q.status) : (OPEN_SET.has(q.status) || q.status === 'Sent' || q.status === 'New'))
      .reduce((s, q) => s + (q.total || 0), 0);

  const regionStats = useMemo(() => {
    const regions = Array.from(new Set(leadsScoped.map(l => getDisplayRegion(l.region)).filter(Boolean))).sort();
    return regions.map(region => {
      const rLeads = leadsScoped.filter(l => getDisplayRegion(l.region) === region);
      const base = buildStats(rLeads);
      const rQuotes = quotes.filter(q => getDisplayRegion(quoteTerritory(q).region) === region);
      return { ...base, region, soldValue: quoteValue(rQuotes, 'sold'), openValue: quoteValue(rQuotes, 'open') };
    });
  }, [leadsScoped, quotes, leadGeo]);

  const storeStats = useMemo(() => {
    const keyBy = l => `${l.store_number || '—'}|${l.store_name || 'Unassigned'}`;
    const map = {};
    leadsScoped.forEach(l => {
      const k = keyBy(l);
      if (!map[k]) map[k] = { store_number: l.store_number || '—', store_name: l.store_name || 'Unassigned', region: l.region || '—', leads: [] };
      map[k].leads.push(l);
    });
    return Object.values(map).map(s => {
      const base = buildStats(s.leads);
      const sQuotes = quotes.filter(q => {
        const t = quoteTerritory(q);
        return (t.store === s.store_number && (s.store_number !== '—' || s.region === t.region));
      });
      return {
        ...base,
        store_number: s.store_number,
        store_name: s.store_name,
        region: s.region,
        soldValue: quoteValue(sQuotes, 'sold'),
        openValue: quoteValue(sQuotes, 'open'),
      };
    });
  }, [leadsScoped, quotes, leadGeo]);

  const sortedStores = useMemo(() => {
    const get = v => {
      switch (storeSort) {
        case 'winRate': return v.winRate == null ? -1 : v.winRate;
        case 'conv': return v.conv;
        case 'total': return v.total;
        case 'sold': return v.sold;
        case 'lost': return v.lost;
        case 'open': return v.open;
        case 'soldValue':
        default: return v.soldValue;
      }
    };
    return [...storeStats].sort((a, b) => {
      const av = get(a), bv = get(b);
      return storeDir === 'asc' ? av - bv : bv - av;
    });
  }, [storeStats, storeSort, storeDir]);

  const flagFor = (s) => {
    if (s.decided >= 3 && s.winRate != null && s.winRate < 0.3) {
      return { label: 'Under-performing', tone: 'bad', icon: <TrendingDown className="w-3 h-3" /> };
    }
    if (s.open >= 12 && s.conv < 0.2) {
      return { label: 'Overloaded', tone: 'warn', icon: <AlertOctagon className="w-3 h-3" /> };
    }
    if (s.decided >= 3 && s.winRate != null && s.winRate >= 0.6) {
      return { label: 'Strong', tone: 'good', icon: <TrendingUp className="w-3 h-3" /> };
    }
    return null;
  };

  const flagBadgeClass = f => f ? ({
    bad: 'bg-red-50 text-red-700 border-red-200',
    warn: 'bg-amber-50 text-amber-700 border-amber-200',
    good: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  }[f.tone]) : '';

  const totals = useMemo(() => {
    const total = leadsScoped.length;
    const sold = leadsScoped.filter(l => SOLD_SET.has(l.status)).length;
    const open = leadsScoped.filter(l => OPEN_SET.has(l.status)).length;
    const lost = leadsScoped.filter(l => LOST_SET.has(l.status)).length;
    const decided = sold + lost;
    const soldValue = quoteValue(quotes, 'sold');
    const openValue = quoteValue(quotes, 'open');
    return { total, sold, open, lost, decided, winRate: decided ? sold / decided : null, soldValue, openValue };
  }, [leadsScoped, quotes]);

  const HEAT_COLS = [
    { key: 'open', label: 'Open', hue: 220 },
    { key: 'sold', label: 'Won', hue: 142 },
    { key: 'lost', label: 'Lost', hue: 0 },
    { key: 'conv', label: 'Conv', hue: 18, pct: true },
    { key: 'soldValue', label: 'Sold Value', hue: 142, money: true },
  ];
  const colMax = HEAT_COLS.reduce((acc, c) => {
    acc[c.key] = Math.max(1, ...regionStats.map(r => (c.pct ? (r.conv || 0) : (c.money ? r.soldValue : r[c.key]))));
    return acc;
  }, {});

  const resetSort = (col) => {
    if (storeSort === col) { setStoreDir(d => d === 'asc' ? 'desc' : 'asc'); }
    else { setStoreSort(col); setStoreDir('desc'); }
  };

  const thCls = 'px-3 py-2 text-left text-[11px] font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer hover:text-foreground select-none whitespace-nowrap';

  return (
    <div className="space-y-6">
      {/* Top KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Leads', value: totals.total.toLocaleString(), sub: `${totals.open} open` },
          { label: 'Won', value: totals.sold.toLocaleString(), sub: `${fmtPct(totals.winRate)} win` },
          { label: 'Lost', value: totals.lost.toLocaleString(), sub: `${totals.decided} decided` },
          { label: 'Sold Value', value: fmtMoney(totals.soldValue), sub: 'closed' },
          { label: 'Open Pipeline', value: fmtMoney(totals.openValue), sub: 'in-flight' },
        ].map(k => (
          <Card key={k.label} className="p-3.5">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wide">{k.label}</p>
            <p className="text-xl font-bold text-foreground mt-1">{k.value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{k.sub}</p>
          </Card>
        ))}
      </div>

      {/* Rep filter */}
      {salesReps.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Filter by rep:</span>
          <Select value={repFilter} onValueChange={setRepFilter}>
            <SelectTrigger className="w-56 h-8 text-xs"><SelectValue placeholder="All reps" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All reps</SelectItem>
              {salesReps.map(r => <SelectItem key={r.email} value={r.email}>{formatPersonName(r.full_name)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Region heatmap */}
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-semibold">Region Heatmap</h3>
          </div>
          <span className="text-xs text-muted-foreground">Cell shade scales with column intensity</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="px-3 py-2 text-left text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Region</th>
                {HEAT_COLS.map(c => (
                  <th key={c.key} className="px-3 py-2 text-right text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">{c.label}</th>
                ))}
                <th className="px-3 py-2 text-right text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Flag</th>
              </tr>
            </thead>
            <tbody>
              {regionStats.length === 0 && (
                <tr><td colSpan={HEAT_COLS.length + 2} className="px-3 py-6 text-center text-muted-foreground text-xs">No regional data</td></tr>
              )}
              {regionStats.map(r => {
                const flag = flagFor(r);
                return (
                  <tr key={r.region} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium text-xs whitespace-nowrap">{r.region} <span className="text-muted-foreground">({r.total})</span></td>
                    {HEAT_COLS.map(c => {
                      const raw = c.pct ? (r.conv || 0) : (c.money ? r.soldValue : r[c.key]);
                      const norm = raw / colMax[c.key];
                      return (
                        <td key={c.key} className="px-3 py-2 text-right">
                          <span className="inline-block min-w-[72px] px-2 py-1 rounded text-xs font-semibold text-foreground" style={heatStyle(norm, c.hue)}>
                            {c.money ? fmtMoney(raw) : c.pct ? fmtPct(raw) : raw.toLocaleString()}
                          </span>
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right">
                      {flag && (
                        <Badge variant="outline" className={`text-[10px] gap-1 ${flagBadgeClass(flag)}`}>
                          {flag.icon}{flag.label}
                        </Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Store breakdown */}
      <Card className="p-4">
        <div className="flex items-center gap-2 mb-3">
          <Store className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-semibold">Store / Region Breakdown</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className={thCls}>Store</th>
                <th className="px-3 py-2 text-left text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Region</th>
                <th className={thCls} onClick={() => resetSort('total')}>Leads</th>
                <th className={thCls} onClick={() => resetSort('open')}>Open</th>
                <th className={thCls} onClick={() => resetSort('sold')}>Won</th>
                <th className={thCls} onClick={() => resetSort('lost')}>Lost</th>
                <th className={thCls} onClick={() => resetSort('winRate')}>Win Rate</th>
                <th className={thCls} onClick={() => resetSort('conv')}>Conv</th>
                <th className={thCls} onClick={() => resetSort('soldValue')}>Sold Value</th>
                <th className="px-3 py-2 text-right text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Flag</th>
              </tr>
            </thead>
            <tbody>
              {sortedStores.length === 0 && (
                <tr><td colSpan={10} className="px-3 py-6 text-center text-muted-foreground text-xs">No store data</td></tr>
              )}
              {sortedStores.map(s => {
                const flag = flagFor(s);
                return (
                  <tr key={`${s.store_number}-${s.region}`} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="px-3 py-2 text-xs whitespace-nowrap">
                      <span className="font-mono font-semibold text-foreground">{s.store_number}</span>
                      {s.store_name && s.store_name !== 'Unassigned' && (
                        <span className="text-muted-foreground block text-[11px] truncate max-w-[160px]">{s.store_name}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{s.region}</td>
                    <td className="px-3 py-2 text-xs text-right">{s.total.toLocaleString()}</td>
                    <td className="px-3 py-2 text-xs text-right">{s.open.toLocaleString()}</td>
                    <td className="px-3 py-2 text-xs text-right font-medium text-emerald-600">{s.sold.toLocaleString()}</td>
                    <td className="px-3 py-2 text-xs text-right text-red-600">{s.lost.toLocaleString()}</td>
                    <td className="px-3 py-2 text-xs text-right font-medium">{fmtPct(s.winRate)}</td>
                    <td className="px-3 py-2 text-xs text-right">{fmtPct(s.conv)}</td>
                    <td className="px-3 py-2 text-xs text-right font-medium">{fmtMoney(s.soldValue)}</td>
                    <td className="px-3 py-2 text-right">
                      {flag && (
                        <Badge variant="outline" className={`text-[10px] gap-1 ${flagBadgeClass(flag)}`}>
                          {flag.icon}{flag.label}
                        </Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-muted-foreground mt-2">
          Under-performing = at least 3 decided leads with win rate under 30% — Overloaded = at least 12 open leads with conversion under 20% — Strong = win rate 60% or higher
        </p>
      </Card>
    </div>
  );
}