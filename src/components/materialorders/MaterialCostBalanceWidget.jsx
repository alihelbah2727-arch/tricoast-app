import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { TrendingUp, TrendingDown, Minus, ChevronDown, ChevronRight, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';

export default function MaterialCostBalanceWidget({ quotes, groupedMaterials }) {
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);

  const allProjects = useMemo(() => {
    return quotes
      .filter(q => groupedMaterials[q.id]?.length > 0)
      .map(q => {
        const mats = groupedMaterials[q.id] || [];
        const totalAllowance = mats.reduce((sum, m) => sum + ((m.material_allowance || 0) * (m.quantity || 1)), 0);
        const totalRetail = mats.reduce((sum, m) => sum + ((m.retail || 0) * (m.quantity || 1)), 0);
        const balance = totalRetail - totalAllowance;
        return { quote: q, totalAllowance, totalRetail, balance };
      })
      .filter(p => p.totalAllowance > 0 || p.totalRetail > 0)
      .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
  }, [quotes, groupedMaterials]);

  const projects = useMemo(() => {
    const q = search.toLowerCase();
    const filtered = q
      ? allProjects.filter(p =>
          p.quote.customer_name?.toLowerCase().includes(q) ||
          p.quote.quote_number?.toLowerCase().includes(q)
        )
      : allProjects;
    return showAll ? filtered : filtered.slice(0, 10);
  }, [allProjects, search, showAll]);

  const visibleTotal = useMemo(() => {
    const q = search.toLowerCase();
    return q
      ? allProjects.filter(p =>
          p.quote.customer_name?.toLowerCase().includes(q) ||
          p.quote.quote_number?.toLowerCase().includes(q)
        )
      : allProjects;
  }, [allProjects, search]);

  const grandTotalAllowance = useMemo(() => visibleTotal.reduce((s, p) => s + p.totalAllowance, 0), [visibleTotal]);
  const grandTotalRetail = useMemo(() => visibleTotal.reduce((s, p) => s + p.totalRetail, 0), [visibleTotal]);
  const grandBalance = grandTotalRetail - grandTotalAllowance;

  const fmt = (n) => n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 2 });

  const [open, setOpen] = useState(false);

  if (allProjects.length === 0) return null;

  return (
    <Card className="p-5 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3 cursor-pointer" onClick={() => setOpen(v => !v)}>
        <div className="flex items-center gap-2">
          {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
          <h2 className="text-sm font-semibold text-foreground">Material Cost Balance (Retail vs Allowance)</h2>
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
                {projects.map(({ quote, totalAllowance, totalRetail, balance }) => {
                  const isPositive = balance > 0;
                  const isZero = balance === 0;
                  return (
                    <tr key={quote.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="px-3 py-2">
                        <div className="font-medium text-foreground">{quote.quote_number}</div>
                        <div className="text-muted-foreground truncate max-w-[180px]">{quote.customer_name}</div>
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
                  );
                })}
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
          <p className="text-xs text-muted-foreground mt-2">Balance = Retail − Allowance (positive = customer owes more than allowance covers).</p>
        </div>
      )}
    </Card>
  );
}