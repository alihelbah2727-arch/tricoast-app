import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { MinusCircle, ExternalLink, Search, Package, Wrench } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';

const fmt = (n) => (Math.abs(n || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const STATUS_STYLES = {
  'Sold': 'bg-emerald-100 text-emerald-700',
  'Sold Paid in Full': 'bg-emerald-100 text-emerald-700',
  'Pending': 'bg-amber-100 text-amber-700',
  'Sent': 'bg-blue-100 text-blue-700',
  'New': 'bg-slate-100 text-slate-600',
  'Cancelled': 'bg-rose-100 text-rose-700',
};

function StatTile({ icon: Icon, label, value, sub, tone }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${tone}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xl font-bold text-foreground">{value}</p>
          <p className="text-xs text-muted-foreground">{label}</p>
          {sub && <p className="text-[11px] text-muted-foreground/80">{sub}</p>}
        </div>
      </div>
    </Card>
  );
}

export default function CreditsAppliedSection() {
  const [query, setQuery] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['finance-credits-applied-full'],
    queryFn: async () => {
      const [quotes, services, materials] = await Promise.all([
        base44.entities.Quote.filter({}, '-updated_date', 2000),
        base44.entities.ServiceLineItem.filter({}, '-updated_date', 2000),
        base44.entities.MaterialLineItem.filter({}, '-updated_date', 2000),
      ]);
      const addOnById = new Map(
        quotes.filter((q) => q.parent_quote_id).map((q) => [q.id, q])
      );
      const creditServices = services.filter(
        (s) => s.line_item_name && s.line_item_name.startsWith('CREDIT — ')
      );
      const creditMaterials = materials.filter(
        (m) => m.material && m.material.startsWith('CREDIT — ')
      );

      const byQuote = new Map();
      const ensure = (quoteId) => {
        let entry = byQuote.get(quoteId);
        if (!entry) {
          entry = { quote: addOnById.get(quoteId), services: [], materials: [] };
          byQuote.set(quoteId, entry);
        }
        return entry;
      };
      creditServices.forEach((s) => {
        if (!addOnById.has(s.quote_id)) return;
        ensure(s.quote_id).services.push(s);
      });
      creditMaterials.forEach((m) => {
        if (!addOnById.has(m.quote_id)) return;
        ensure(m.quote_id).materials.push(m);
      });

      const groups = [...byQuote.values()]
        .filter((g) => g.quote)
        .map((g) => {
          const svcTotal = g.services.reduce((sum, s) => sum + Math.abs(s.total_price || 0), 0);
          const matTotal = g.materials.reduce((sum, m) => sum + Math.abs((m.unit_price || 0) * (m.quantity || 1)), 0);
          return { ...g, total: svcTotal + matTotal };
        })
        .sort((a, b) => b.total - a.total);

      const totalCredit = groups.reduce((sum, g) => sum + g.total, 0);
      const serviceTotal = creditServices.reduce((sum, s) => sum + Math.abs(s.total_price || 0), 0);
      const materialTotal = creditMaterials.reduce((sum, m) => sum + Math.abs((m.unit_price || 0) * (m.quantity || 1)), 0);
      return {
        groups,
        totalCredit,
        serviceCount: creditServices.length,
        materialCount: creditMaterials.length,
        serviceTotal,
        materialTotal,
        itemCount: creditServices.length + creditMaterials.length,
        quoteCount: groups.length,
      };
    },
    staleTime: 60000,
  });

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Loading credit-back summary…</p>;
  }

  const {
    groups = [],
    totalCredit = 0,
    serviceCount = 0,
    materialCount = 0,
    serviceTotal = 0,
    materialTotal = 0,
    itemCount = 0,
    quoteCount = 0,
  } = data || {};

  const filteredGroups = query.trim()
    ? groups.filter((g) =>
        `${g.quote?.customer_name || ''} ${g.quote?.quote_number || ''}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      )
    : groups;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <MinusCircle className="w-5 h-5 text-indigo-600" />
          Credit-Back Aggregation
        </h2>
        <p className="text-sm text-muted-foreground">
          All credit-back line items applied across add-on contracts
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile
          icon={MinusCircle}
          label="Total Credited"
          value={`$${fmt(totalCredit)}`}
          tone="bg-indigo-100 text-indigo-600"
        />
        <StatTile
          icon={MinusCircle}
          label="Credit Line Items"
          value={itemCount}
          sub={`${serviceCount} service · ${materialCount} material`}
          tone="bg-rose-100 text-rose-600"
        />
        <StatTile
          icon={Wrench}
          label="Service Credits"
          value={`$${fmt(serviceTotal)}`}
          sub={`${serviceCount} items`}
          tone="bg-amber-100 text-amber-600"
        />
        <StatTile
          icon={Package}
          label="Material Credits"
          value={`$${fmt(materialTotal)}`}
          sub={`${materialCount} items`}
          tone="bg-blue-100 text-blue-600"
        />
      </div>

      <Card className="p-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <p className="text-sm font-semibold">
            {quoteCount} contract{quoteCount !== 1 ? 's' : ''} with credits applied
          </p>
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search customer or quote #…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        {filteredGroups.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            No credit-back line items applied yet.
          </p>
        ) : (
          <div className="space-y-2 max-h-[520px] overflow-y-auto">
            {filteredGroups.map((g) => {
              const status = g.quote?.status;
              return (
                <div key={g.quote.id} className="border rounded-lg p-3 bg-card hover:shadow-sm transition-shadow">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold truncate">{g.quote.customer_name}</p>
                        {status && (
                          <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${STATUS_STYLES[status] || 'bg-slate-100 text-slate-600'}`}>
                            {status}
                          </span>
                        )}
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold">Add-On</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {g.quote.quote_number} · {g.services.length + g.materials.length} credit item{g.services.length + g.materials.length !== 1 ? 's' : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-indigo-700">−${fmt(g.total)}</p>
                      <Link to={`/quote/${g.quote.id}`} className="text-[11px] text-muted-foreground hover:text-primary inline-flex items-center gap-0.5">
                        Open <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                  <div className="space-y-1">
                    {g.services.map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-2 pl-2 py-0.5 border-l-2 border-amber-300">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Wrench className="w-3 h-3 text-amber-500 shrink-0" />
                          <span className="text-xs text-muted-foreground truncate">{s.line_item_name}</span>
                        </div>
                        <span className="text-xs font-medium text-rose-600 shrink-0">−${fmt(s.total_price)}</span>
                      </div>
                    ))}
                    {g.materials.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-2 pl-2 py-0.5 border-l-2 border-blue-300">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Package className="w-3 h-3 text-blue-500 shrink-0" />
                          <span className="text-xs text-muted-foreground truncate">{m.material} ×{m.quantity || 1}</span>
                        </div>
                        <span className="text-xs font-medium text-rose-600 shrink-0">−${fmt((m.unit_price || 0) * (m.quantity || 1))}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}