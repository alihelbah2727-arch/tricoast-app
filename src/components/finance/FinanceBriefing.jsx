import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import {
  DollarSign, FileSignature, ShieldAlert, Clock, TrendingUp, ArrowRight,
} from 'lucide-react';

const currency = (v) => (v || 0).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });

export default function FinanceBriefing() {
  const navigate = useNavigate();

  const { data: sold = [] } = useQuery({
    queryKey: ['finance-briefing-sold'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000),
  });
  const { data: soldPif = [] } = useQuery({
    queryKey: ['finance-briefing-soldpif'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 500),
  });
  const { data: restricted = [] } = useQuery({
    queryKey: ['finance-briefing-restricted'],
    queryFn: () => base44.entities.Installer.filter({ is_restricted: true }),
  });
  const { data: expiredCreds = [] } = useQuery({
    queryKey: ['finance-briefing-expired-creds'],
    queryFn: () => base44.entities.VendorCredential.filter({ status: 'Expired' }),
  });

  const active = [...sold, ...soldPif].filter(q => q.is_active !== false);
  const pipelineValue = active.reduce((s, q) => s + (q.total || 0), 0);
  const paidValue = soldPif.reduce((s, q) => s + (q.total || 0), 0);
  const unsignedCount = active.filter(q => !q.customer_signature && !q.rep_signature && !q.signed_contract_url).length;
  const overdueCount = active.filter(q => {
    if (!q.quote_date) return false;
    return Math.floor((Date.now() - new Date(q.quote_date).getTime()) / 86400000) > 30;
  }).length;
  const nonCompliantCount = restricted.length + expiredCreds.length;

  const tiles = [
    {
      label: 'Active Pipeline',
      value: currency(pipelineValue),
      sub: `${active.length} sold jobs`,
      icon: TrendingUp,
      tone: 'text-emerald-600 bg-emerald-50',
      onClick: () => navigate('/payment-summary'),
    },
    {
      label: 'Paid In Full',
      value: currency(paidValue),
      sub: `${soldPif.length} completed`,
      icon: DollarSign,
      tone: 'text-blue-600 bg-blue-50',
      onClick: () => navigate('/payment-summary'),
    },
    {
      label: 'Overdue Payments',
      value: overdueCount,
      sub: 'Outstanding > 30 days',
      icon: Clock,
      tone: overdueCount > 0 ? 'text-amber-600 bg-amber-50' : 'text-muted-foreground bg-muted',
      onClick: () => navigate('/payment-summary'),
      alert: overdueCount > 0,
    },
    {
      label: 'Unsigned Contracts',
      value: unsignedCount,
      sub: 'Sold, awaiting signature',
      icon: FileSignature,
      tone: unsignedCount > 0 ? 'text-rose-600 bg-rose-50' : 'text-muted-foreground bg-muted',
      onClick: () => navigate('/signed-contracts'),
      alert: unsignedCount > 0,
    },
    {
      label: 'Compliance Issues',
      value: nonCompliantCount,
      sub: 'Restricted / expired',
      icon: ShieldAlert,
      tone: nonCompliantCount > 0 ? 'text-orange-600 bg-orange-50' : 'text-emerald-600 bg-emerald-50',
      onClick: () => navigate('/payment-holds'),
      alert: nonCompliantCount > 0,
    },
  ];

  const priorityCount = overdueCount + unsignedCount + nonCompliantCount;

  return (
    <Card className="overflow-hidden border-primary/20">
      <div className="bg-gradient-to-r from-secondary to-secondary/90 px-5 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-white">Finance Briefing</span>
          <span className="text-xs text-white/50">
            {new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' })}
          </span>
        </div>
        {priorityCount > 0 ? (
          <span className="text-xs font-medium text-amber-300">
            {priorityCount} item{priorityCount > 1 ? 's' : ''} need attention
          </span>
        ) : (
          <span className="text-xs font-medium text-emerald-300">All clear</span>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 divide-x divide-border">
        {tiles.map((t, i) => (
          <button
            key={i}
            onClick={t.onClick}
            className="flex items-start gap-3 p-4 text-left hover:bg-muted/40 transition-colors group"
          >
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${t.tone}`}>
              <t.icon className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground truncate">{t.label}</p>
              <p className="text-lg font-bold text-foreground leading-tight">{t.value}</p>
              <p className="text-[11px] text-muted-foreground truncate">{t.sub}</p>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-muted-foreground/40 group-hover:text-primary transition-colors shrink-0 mt-1" />
          </button>
        ))}
      </div>
    </Card>
  );
}