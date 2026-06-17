import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { DollarSign, TrendingUp, FileText, Award, ChevronRight } from 'lucide-react';
import { getCommission, formatCurrency } from '@/lib/quoteUtils';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';

const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_MONTH = new Date().getMonth();

function StatCard({ label, value, sub, color, icon: Icon }) {
  return (
    <div className={`rounded-xl p-4 flex items-start gap-3 ${color}`}>
      <div className="p-2 rounded-lg bg-white/60">
        <Icon className="w-4 h-4" />
      </div>
      <div>
        <p className="text-xs font-medium opacity-70">{label}</p>
        <p className="text-lg font-bold">{value}</p>
        {sub && <p className="text-xs opacity-60 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

export default function CommissionTracker() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data: slabs = [] } = useQuery({
    queryKey: ['commission-slabs'],
    queryFn: () => base44.entities.CommissionSlab.list('sort_order'),
  });

  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['my-quotes-commission', user?.email],
    queryFn: () => base44.entities.Quote.filter({ sales_rep_email: user?.email }, '-quote_date', 200),
    enabled: !!user?.email,
  });

  const customRate = user?.commission_rate || null;

  const stats = useMemo(() => {
    const sold = quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');

    // All time
    const allTimeCommission = sold.reduce((sum, q) => {
      const { amount } = getCommission(q.total, slabs, customRate, q.subtotal, q.afsDifference || 0);
      return sum + amount;
    }, 0);

    // This year
    const yearSold = sold.filter(q => {
      if (!q.quote_date) return false;
      return new Date(q.quote_date).getFullYear() === CURRENT_YEAR;
    });
    const yearCommission = yearSold.reduce((sum, q) => {
      const { amount } = getCommission(q.total, slabs, customRate, q.subtotal, q.afsDifference || 0);
      return sum + amount;
    }, 0);
    const yearRevenue = yearSold.reduce((sum, q) => sum + (q.total || 0), 0);

    // This month
    const monthSold = sold.filter(q => {
      if (!q.quote_date) return false;
      const d = new Date(q.quote_date);
      return d.getFullYear() === CURRENT_YEAR && d.getMonth() === CURRENT_MONTH;
    });
    const monthCommission = monthSold.reduce((sum, q) => {
      const { amount } = getCommission(q.total, slabs, customRate, q.subtotal, q.afsDifference || 0);
      return sum + amount;
    }, 0);

    // Recent sold quotes for list
    const recent = [...sold]
      .sort((a, b) => new Date(b.quote_date) - new Date(a.quote_date))
      .slice(0, 5)
      .map(q => {
        const { slab, amount } = getCommission(q.total, slabs, customRate, q.subtotal, q.afsDifference || 0);
        return { ...q, commissionAmount: amount, commissionSlab: slab };
      });

    return { allTimeCommission, yearCommission, yearRevenue, monthCommission, yearSoldCount: yearSold.length, monthSoldCount: monthSold.length, recent };
  }, [quotes, slabs, customRate]);

  if (isLoading) return null;

  return (
    <Card className="p-5 space-y-5">
      <div className="flex items-center gap-2">
        <div className="p-2 rounded-lg bg-emerald-100">
          <Award className="w-4 h-4 text-emerald-700" />
        </div>
        <div>
          <h2 className="font-semibold text-base">My Commission Tracker</h2>
          <p className="text-xs text-muted-foreground">Based on Sold &amp; Paid in Full quotes</p>
        </div>
        {customRate && (
          <span className="ml-auto text-xs font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary">
            Custom Rate: {customRate}%
          </span>
        )}
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard
          label="This Month"
          value={`$${formatCurrency(stats.monthCommission)}`}
          sub={`${stats.monthSoldCount} sold`}
          color="bg-emerald-50 text-emerald-800"
          icon={DollarSign}
        />
        <StatCard
          label={`${CURRENT_YEAR} Commission`}
          value={`$${formatCurrency(stats.yearCommission)}`}
          sub={`${stats.yearSoldCount} sold`}
          color="bg-blue-50 text-blue-800"
          icon={TrendingUp}
        />
        <StatCard
          label={`${CURRENT_YEAR} Revenue`}
          value={`$${formatCurrency(stats.yearRevenue)}`}
          sub="Total sold value"
          color="bg-amber-50 text-amber-800"
          icon={FileText}
        />
        <StatCard
          label="All-Time Commission"
          value={`$${formatCurrency(stats.allTimeCommission)}`}
          sub="Lifetime earnings"
          color="bg-purple-50 text-purple-800"
          icon={Award}
        />
      </div>

      {/* Recent Sold Jobs */}
      {stats.recent.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Recent Sold Jobs</p>
          <div className="divide-y rounded-lg border overflow-hidden">
            {stats.recent.map(q => (
              <div
                key={q.id}
                className="flex items-center justify-between px-4 py-2.5 hover:bg-muted/30 cursor-pointer transition-colors group"
                onClick={() => navigate(`/quote/${q.id}`)}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{q.customer_name}</p>
                  <p className="text-xs text-muted-foreground">{q.quote_number} · {q.quote_date ? format(new Date(q.quote_date), 'MMM d, yyyy') : '—'}</p>
                </div>
                <div className="flex items-center gap-3 ml-3 shrink-0">
                  <div className="text-right">
                    <p className="text-sm font-semibold text-emerald-700">+${formatCurrency(q.commissionAmount)}</p>
                    <p className="text-xs text-muted-foreground">{q.commissionSlab} · ${formatCurrency(q.total)}</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {stats.recent.length === 0 && (
        <div className="text-center py-6 text-sm text-muted-foreground">
          No sold quotes yet — your commissions will appear here once you close a deal!
        </div>
      )}
    </Card>
  );
}