import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AlertCircle, Clock, CheckCircle2, Package } from 'lucide-react';
import { isAfter, parseISO } from 'date-fns';
import PurchasingActionMenu from '@/components/purchasing/PurchasingActionMenu';

export default function MaterialOrderActivitySummary({ materials, quote, materialOrder }) {
  const navigate = useNavigate();
  const summary = useMemo(() => {
    const today = new Date();
    let pendingOnlineOrders = 0;
    let overdueETAs = 0;
    let awaitingConfirmation = 0;

    materials.forEach(m => {
      // Pending Online Orders: source is Online AND not yet Delivered
      if (m.source === 'Online' && m.online_order_status && m.online_order_status !== 'Delivered') {
        pendingOnlineOrders++;
      }

      // Overdue ETAs: ETA has passed AND not yet Delivered AND not received on site
      if (m.eta && m.online_order_status !== 'Delivered' && !m.received_on_site) {
        try {
          const etaDate = parseISO(m.eta);
          if (isAfter(today, etaDate)) {
            overdueETAs++;
          }
        } catch {
          // Skip invalid dates
        }
      }

      // Awaiting On-Site Confirmation: not yet marked as received
      if (!m.received_on_site) {
        awaitingConfirmation++;
      }
    });

    return { pendingOnlineOrders, overdueETAs, awaitingConfirmation };
  }, [materials]);

  const items = [
    {
      label: 'Pending Online Orders',
      count: summary.pendingOnlineOrders,
      icon: Package,
      color: 'text-blue-600',
      bgColor: 'bg-blue-50'
    },
    {
      label: 'Overdue ETAs',
      count: summary.overdueETAs,
      icon: AlertCircle,
      color: 'text-red-600',
      bgColor: 'bg-red-50'
    },
    {
      label: 'Awaiting Confirmation',
      count: summary.awaitingConfirmation,
      icon: Clock,
      color: 'text-amber-600',
      bgColor: 'bg-amber-50'
    }
  ];

  return (
    <Card className="mb-6">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-muted-foreground" />
            Activity Summary
          </div>
          {quote && (
            <PurchasingActionMenu quote={quote} materialOrder={materialOrder} />
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {items.map((item, idx) => {
            const Icon = item.icon;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => navigate('/material-orders')}
                className={`p-4 rounded-lg ${item.bgColor} text-left w-full hover:opacity-80 hover:shadow-sm transition-all cursor-pointer`}
              >
                <div className="flex items-start gap-3">
                  <Icon className={`w-5 h-5 ${item.color} flex-shrink-0 mt-0.5`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground font-medium mb-1">{item.label}</p>
                    <p className={`text-2xl font-bold ${item.color}`}>{item.count}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}