import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { DollarSign, AlertTriangle, PenLine, ShieldAlert } from 'lucide-react';
import { Card } from '@/components/ui/card';

export default function FinancePulseMetrics() {
  const navigate = useNavigate();

  const { data: soldQuotes = [] } = useQuery({
    queryKey: ['finance-pulse-quotes'],
    queryFn: async () => {
      const [sold, pif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 500),
      ]);
      return [...sold, ...pif];
    },
  });

  const { data: paidQuotes = [] } = useQuery({
    queryKey: ['finance-pulse-paid'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 500),
  });

  const { data: restrictedInstallers = [] } = useQuery({
    queryKey: ['finance-pulse-restricted'],
    queryFn: () => base44.entities.Installer.filter({ is_restricted: true }),
  });

  const { data: expiredCredentials = [] } = useQuery({
    queryKey: ['finance-pulse-expired-creds'],
    queryFn: () => base44.entities.VendorCredential.filter({ status: 'Expired' }),
  });

  const activeQuotes = soldQuotes.filter(q => q.is_active !== false);
  const unsignedSold = activeQuotes.filter(q => !q.signed_contract_url && !q.customer_signature).length;
  const totalPipeline = activeQuotes.reduce((sum, q) => sum + (q.subtotal || q.total || 0), 0);
  const nonCompliant = restrictedInstallers.length + expiredCredentials.length;

  const metrics = [
    {
      label: 'Active Sold Pipeline',
      value: `$${totalPipeline.toLocaleString('en-CA', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
      sub: `${activeQuotes.length} sold jobs`,
      icon: DollarSign,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
      path: '/payment-summary',
    },
    {
      label: 'Unsigned Contracts',
      value: unsignedSold,
      sub: 'Sold jobs missing signature',
      icon: PenLine,
      color: unsignedSold > 0 ? 'text-amber-600' : 'text-teal-600',
      bg: unsignedSold > 0 ? 'bg-amber-50' : 'bg-teal-50',
      path: '/signed-contracts',
      alert: unsignedSold > 0,
    },
    {
      label: 'Overdue / At Risk',
      value: activeQuotes.filter(q => {
        if (!q.quote_date) return false;
        const daysSince = (Date.now() - new Date(q.quote_date).getTime()) / 86400000;
        return daysSince > 60;
      }).length,
      sub: 'Sold jobs older than 60 days',
      icon: AlertTriangle,
      color: 'text-red-600',
      bg: 'bg-red-50',
      path: '/overdue-payments',
    },
    {
      label: 'Non-Compliant Contractors',
      value: nonCompliant,
      sub: 'Restricted or expired credentials',
      icon: ShieldAlert,
      color: nonCompliant > 0 ? 'text-rose-600' : 'text-slate-500',
      bg: nonCompliant > 0 ? 'bg-rose-50' : 'bg-slate-50',
      path: '/payment-holds',
      alert: nonCompliant > 0,
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {metrics.map((m) => (
        <Card
          key={m.label}
          onClick={() => navigate(m.path)}
          className="p-5 cursor-pointer hover:shadow-md transition-shadow group"
        >
          <div className="flex items-center justify-between mb-3">
            <div className={`w-9 h-9 rounded-lg ${m.bg} flex items-center justify-center`}>
              <m.icon className={`w-4.5 h-4.5 ${m.color}`} />
            </div>
            {m.alert && (
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
            )}
          </div>
          <div className={`text-2xl font-bold ${m.color}`}>{m.value}</div>
          <div className="text-sm font-medium text-foreground mt-0.5 group-hover:text-primary transition-colors">{m.label}</div>
          <div className="text-xs text-muted-foreground mt-0.5">{m.sub}</div>
        </Card>
      ))}
    </div>
  );
}