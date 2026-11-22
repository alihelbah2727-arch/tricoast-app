import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { TrendingUp, TrendingDown, Minus, ChevronDown, ChevronRight, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';

function ProjectRow({ quote, totalAllowance, totalRetail, balance, materials, fmt }) {
  const [expanded, setExpanded] = useState(false);
  const isPositive = balance > 0;
  const isZero = balance === 0;

  return (
    <>
      <tr
        className="border-b hover:bg-muted/30 transition-colors cursor-pointer"
        onClick={() => setExpanded(v => !v)}
      >
        <td className="px-3 py-2">
          <div className="flex items-center gap-1.5">
            {expanded
              ? <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
              : <ChevronRight className="w-3 h-3 text-muted-foreground shrink-0" />}
            <div>
              <div className="font-medium text-foreground">{quote.quote_number}</div>
              <div className="text-muted-foreground truncate max-w-[160px]">{quote.customer_name}</div>
            </div>
          </div>
        </td>
        <td className="px-3 py-2 text-right text-amber-700 font-medium">{fmt(totalAllowance)}</td>
        <td className="px-3 py-2 text-right text-blue-700 font-medium">{fmt(totalRetail)}</td>
        <td className={`px-3 py-2 text-right font-bold ${isPositive ? 'text-emerald-600' : isZero ? 'text-muted-foreground' : 'text-red-600'}`}>
          {isPositive ? '+' : ''}{fmt(balance)}
        </td>
        <td className="px-3 py-2 text-center">
          {isZero ? (
            <Minus className="w-4 h-4 text-muted-foreground mx-auto" />
          ) : isPositive ? (
            <TrendingUp className="w-4 h-4 text-emerald-500 mx-auto" />
          ) : (
            <TrendingDown className="w-4 h-4 text-red-500 mx-auto" />
          )}
        </td>
      </tr>
      {expanded && materials.map((m, i) => {
        const lineAllowance = m.total_allowance || ((m.material_allowance || 0) * (m.quantity || 1));
        const lineRetail = m.retail || 0;
        const lineBalance = lineRetail - lineAllowance;
        const linePositive = lineBalance > 0;
        const lineZero = lineBalance === 0;
        return (
          <tr key={i} className="bg-muted/20 border-b last:border-b-0 text-[11px]">
            <td className="pl-9 pr-3 py-1.5 text-muted-foreground">
              <div className="font-medium text-foreground/80 truncate max-w-[200px]">{m.material || '—'}</div>
              {m.sku && <div className="text-muted-foreground/70">SKU: {m.sku}</div>}
              {m.quantity > 1 && <div className="text-muted-foreground/70">Qty: {m.quantity}</div>}
            </td>
            <td className="px-3 py-1.5 text-right text-amber-600">{fmt(lineAllowance)}</td>
            <td className="px-3 py-1.5 text-right text-blue-600">{fmt(lineRetail)}</td>
            <td className={`px-3 py-1.5 text-right font-semibold ${linePositive ? 'text-emerald-600' : lineZero ? 'text-muted-foreground' : 'text-red-500'}`}>
              {linePositive ? '+' : ''}{fmt(lineBalance)}
            </td>
            <td />
          </tr>
        );
      })}
    </>
  );
}

export default function MaterialCostBalanceWidget({ quotes, groupedMaterials }) {
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState(false);

  const allProjects = useMemo(() => {
    return quotes
      .filter(q => groupedMaterials[q.id]?.length > 0)
      .map(q => {
        const mats = groupedMaterials[q.id] || [];
        const totalAllowance = mats.reduce((sum, m) => sum + (m.total_allowance || ((m.material_allowance || 0) * (m.quantity || 1))), 0);
        const totalRetail = mats.reduce((sum, m) => sum + (m.retail || 0), 0);
        const balance = totalRetail - totalAllowance;
        return { quote: q, totalAllowance, totalRetail, balance, materials: mats };
      })
      .filter(p => p.totalAllowance > 0 || p.totalRetail > 0)
      .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
  }, [quotes, groupedMaterials]);

  const visibleTotal = useMemo(() => {
    const q = search.toLowerCase();
    return q
      ? allProjects.filter(p =>
          p.quote.customer_name?.toLowerCase().includes(q) ||
          p.quote.quote_number?.toLowerCase().includes(q)
        )
      : allProjects;
  }, [allProjects, search]);

  const projects = useMemo(() => {
    return showAll ? visibleTotal : visibleTotal.slice(0, 10);
  }, [visibleTotal, showAll]);

  const grandTotalAllowance = useMemo(() => visibleTotal.reduce((s, p) => s + p.totalAllowance, 0), [visibleTotal]);
  const grandTotalRetail = useMemo(() => visibleTotal.reduce((s, p) => s + p.totalRetail, 0), [visibleTotal]);
  const grandBalance = grandTotalRetail - grandTotalAllowance;

  const fmt = (n) => n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 2 });

  if (allProjects.length === 0) return null;

  return (
    <Card className="p-5 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 cursor-pointer" onClick={() => setOpen(v => !v)}>
        <div className="flex items-center gap-2">
          {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
          <h2 className="text-sm font-semibold text-foreground">Material Cost Balance (Total Allowance vs Retail)</h2>
        </div>
        <div className="flex gap-4 text-xs">
          <div className="text-center">
            <div className="text-muted-foreground mb-0.5">Total Allowance</div>
            <div className="font-semibold text-amber-600">{fmt(grandTotalAllowance)}</div>
          </div>
          <div className="text-center">
            <div className="text-muted-foreground mb-0.5">Total Retail</div>
            <div className="font-semibold text-blue-600">{fmt(grandTotalRetail)}</div>
          </div>
          <div className="text-center">
            <div className="text-muted-foreground mb-0.5">Net Balance</div>
            <div className={`font-bold text-sm ${grandBalance > 0 ? 'text-emerald-600' : grandBalance < 0 ? 'text-red-600' : 'text-muted-foreground'}`}>
              {grandBalance > 0 ? '+' : ''}{fmt(grandBalance)}
            </div>
          </div>
        </div>
      </div>

      {open && (
        <div className="mt-4">
          <div className="flex items-center gap-2 mb-3">
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={e => { setSearch(e.target.value); setShowAll(false); }}
                placeholder="Search by quote # or customer..."
                className="pl-8 h-8 text-xs"
                onClick={e => e.stopPropagation()}
              />
            </div>
            <span className="text-xs text-muted-foreground">{visibleTotal.length} project{visibleTotal.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left px-3 py-2 font-medium text-muted-foreground">Project</th>
                  <th className="text-right px-3 py-2 font-medium text-muted-foreground">Allowance</th>
                  <th className="text-right px-3 py-2 font-medium text-muted-foreground">Retail</th>
                  <th className="text-right px-3 py-2 font-medium text-muted-foreground">Balance Owed</th>
                  <th className="px-3 py-2 font-medium text-muted-foreground text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {projects.map(({ quote, totalAllowance, totalRetail, balance, materials }) => (
                  <ProjectRow
                    key={quote.id}
                    quote={quote}
                    totalAllowance={totalAllowance}
                    totalRetail={totalRetail}
                    balance={balance}
                    materials={materials}
                    fmt={fmt}
                  />
                ))}
              </tbody>
            </table>
          </div>
          {visibleTotal.length > 10 && (
            <button
              className="mt-2 text-xs text-primary hover:underline w-full text-center"
              onClick={() => setShowAll(v => !v)}
            >
              {showAll ? 'Show less' : `Show all ${visibleTotal.length} projects`}
            </button>
          )}
          <p className="text-xs text-muted-foreground mt-2">Click any row to expand line items. Balance = Retail − Allowance.</p>
        </div>
      )}
    </Card>
  );
}