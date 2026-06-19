import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/quoteUtils';
import { Target, Pencil, Check, X } from 'lucide-react';

const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM

function ProgressBar({ pct }) {
  const capped = Math.min(pct, 100);
  const color = pct >= 100 ? 'bg-emerald-500' : pct >= 70 ? 'bg-amber-400' : 'bg-red-400';
  return (
    <div className="w-full bg-muted rounded-full h-2 mt-1">
      <div className={`${color} h-2 rounded-full transition-all`} style={{ width: `${capped}%` }} />
    </div>
  );
}

export default function RepTargetTracker({ repPerformanceData, selectedMonth = currentMonth }) {
  const queryClient = useQueryClient();
  const [editingRep, setEditingRep] = useState(null);
  const [draftValue, setDraftValue] = useState('');

  const { data: targets = [] } = useQuery({
    queryKey: ['sales-targets', selectedMonth],
    queryFn: () => base44.entities.SalesTarget.filter({ month: selectedMonth }),
  });

  // Fetch all quotes to compute month-specific revenue independent of dashboard filters
  const { data: allQuotes = [] } = useQuery({
    queryKey: ['rep-tracker-quotes'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 1000),
  });

  // Revenue per rep for the selected month only
  const monthRevenueMap = useMemo(() => {
    const map = {};
    allQuotes
      .filter(q => (q.status === 'Sold' || q.status === 'Sold Paid in Full') && (q.created_date || '').startsWith(selectedMonth))
      .forEach(q => {
        map[q.sales_rep_email] = (map[q.sales_rep_email] || 0) + (q.total || 0);
      });
    return map;
  }, [allQuotes, selectedMonth]);

  const saveMutation = useMutation({
    mutationFn: async ({ repEmail, repName, value }) => {
      const existing = targets.find(t => t.rep_email === repEmail);
      if (existing) {
        return base44.entities.SalesTarget.update(existing.id, { revenue_target: value });
      }
      return base44.entities.SalesTarget.create({
        rep_email: repEmail,
        rep_name: repName,
        month: selectedMonth,
        revenue_target: value,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales-targets', selectedMonth] });
      setEditingRep(null);
    },
  });

  const targetMap = useMemo(() => {
    const map = {};
    targets.forEach(t => { map[t.rep_email] = t.revenue_target; });
    return map;
  }, [targets]);

  const rows = repPerformanceData.map(rep => {
    const target = targetMap[rep.email] || 0;
    const monthRevenue = monthRevenueMap[rep.email] || 0;
    const pct = target > 0 ? Math.round((monthRevenue / target) * 100) : 0;
    return { ...rep, monthRevenue, target, pct };
  });

  const handleEdit = (rep) => {
    setEditingRep(rep.email);
    setDraftValue(String(targetMap[rep.email] || ''));
  };

  const handleSave = (rep) => {
    const val = parseFloat(draftValue);
    if (isNaN(val) || val < 0) return;
    saveMutation.mutate({ repEmail: rep.email, repName: rep.fullName, value: val });
  };

  return (
    <Card className="overflow-hidden">
      <div className="px-5 py-4 border-b flex items-center gap-2">
        <div className="p-1.5 rounded-lg bg-purple-100">
          <Target className="w-4 h-4 text-purple-600" />
        </div>
        <div>
          <h2 className="font-semibold text-sm">Monthly Revenue Targets</h2>
          <p className="text-xs text-muted-foreground">
            {new Date(selectedMonth + '-02').toLocaleString('default', { month: 'long', year: 'numeric' })}
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-10">No rep data available</p>
      ) : (
        <div className="divide-y">
          {rows.map(rep => (
            <div key={rep.email} className="px-5 py-4">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{rep.fullName}</p>
                  <div className="flex items-center gap-3 mt-0.5 flex-wrap text-xs text-muted-foreground">
                    <span>Actual: <span className="font-semibold text-foreground">{formatCurrency(rep.monthRevenue)}</span></span>
                    {rep.target > 0 && (
                      <span>Target: <span className="font-semibold text-foreground">{formatCurrency(rep.target)}</span></span>
                    )}
                    {rep.target > 0 && (
                      <span className={`font-semibold ${rep.pct >= 100 ? 'text-emerald-600' : rep.pct >= 70 ? 'text-amber-600' : 'text-red-500'}`}>
                        {rep.pct}%
                      </span>
                    )}
                  </div>
                  {rep.target > 0 && <ProgressBar pct={rep.pct} />}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {editingRep === rep.email ? (
                    <>
                      <Input
                        type="number"
                        value={draftValue}
                        onChange={e => setDraftValue(e.target.value)}
                        className="w-32 h-8 text-sm"
                        placeholder="Target $"
                        autoFocus
                        onKeyDown={e => { if (e.key === 'Enter') handleSave(rep); if (e.key === 'Escape') setEditingRep(null); }}
                      />
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-emerald-600" onClick={() => handleSave(rep)}>
                        <Check className="w-4 h-4" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" onClick={() => setEditingRep(null)}>
                        <X className="w-4 h-4" />
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="outline" className="gap-1.5 text-xs h-8" onClick={() => handleEdit(rep)}>
                      <Pencil className="w-3 h-3" />
                      {rep.target > 0 ? 'Edit Target' : 'Set Target'}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}