import React from 'react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Clock, CheckCircle2, AlertCircle, DollarSign, FileSignature, CreditCard, ArrowRight, ExternalLink, Send } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import moment from 'moment';
import { useNavigate, Link } from 'react-router-dom';
import { inactiveOwnerKeys, isCredentialOwnedByInactive } from '@/lib/inactiveOwners';

const ACTIVITY_ICONS = {
  payment_verified: { icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50' },
  contract_signed: { icon: FileSignature, color: 'text-blue-600', bg: 'bg-blue-50' },
  quote_sold: { icon: DollarSign, color: 'text-amber-600', bg: 'bg-amber-50' },
  compliance_issue: { icon: AlertCircle, color: 'text-rose-600', bg: 'bg-rose-50' },
  payment_received: { icon: CreditCard, color: 'text-purple-600', bg: 'bg-purple-50' },
  default: { icon: Clock, color: 'text-slate-600', bg: 'bg-slate-50' },
};

function ActivityItem({ activity, onClick }) {
  const IconConfig = ACTIVITY_ICONS[activity.type] || ACTIVITY_ICONS.default;
  
  return (
    <div
      className={`flex items-start gap-3 py-3 border-b last:border-b-0 rounded-lg px-1 -mx-1 transition-colors ${activity.quoteId ? 'cursor-pointer hover:bg-muted/40' : ''}`}
      onClick={activity.quoteId ? onClick : undefined}
    >
      <div className={`w-9 h-9 rounded-lg ${IconConfig.bg} flex items-center justify-center flex-shrink-0`}>
        <IconConfig.icon className={`w-4 h-4 ${IconConfig.color}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground truncate">{activity.description}</p>
        <p className="text-xs text-muted-foreground mt-0.5">
          {moment(activity.timestamp).fromNow()}
        </p>
      </div>
      {activity.quoteNumber && (
        <Badge variant="outline" className="text-xs flex-shrink-0">
          {activity.quoteNumber}
        </Badge>
      )}
      {activity.quoteId && <ArrowRight className="w-3.5 h-3.5 text-muted-foreground shrink-0 self-center" />}
    </div>
  );
}

export default function FinanceActionsActivity() {
  const navigate = useNavigate();
  const { data: activities = [] } = useQuery({
    queryKey: ['finance-activities'],
    queryFn: async () => {
      const [quoteReports, quotes] = await Promise.all([
        base44.entities.QuoteReport.list('-payment_1_date', 50),
        base44.entities.Quote.filter({ status: 'Sold' }, '-quote_date', 50),
      ]);
      
      const activities = [];
      
      quoteReports.forEach(report => {
        if (report.payment_1_verified && report.payment_1_date) {
          const quote = quotes.find(q => q.id === report.quote_id);
          activities.push({
            type: 'payment_verified',
            description: `Payment 1 verified for ${quote?.customer_name || 'Job'}`,
            timestamp: report.payment_1_date,
            quoteNumber: quote?.quote_number,
            quoteId: quote?.id,
          });
        }
        if (report.payment_2_verified && report.payment_2_date) {
          const quote = quotes.find(q => q.id === report.quote_id);
          activities.push({
            type: 'payment_verified',
            description: `Payment 2 verified for ${quote?.customer_name || 'Job'}`,
            timestamp: report.payment_2_date,
            quoteNumber: quote?.quote_number,
            quoteId: quote?.id,
          });
        }
      });
      
      quotes.forEach(quote => {
        if (quote.customer_signature && quote.customer_signature_date) {
          activities.push({
            type: 'contract_signed',
            description: `Contract signed by ${quote.customer_name}`,
            timestamp: quote.customer_signature_date,
            quoteNumber: quote.quote_number,
            quoteId: quote.id,
          });
        }
        if (quote.status === 'Sold' && quote.quote_date) {
          const soldDate = new Date(quote.quote_date);
          const now = new Date();
          const daysAgo = Math.floor((now - soldDate) / (1000 * 60 * 60 * 24));
          if (daysAgo <= 7) {
            activities.push({
              type: 'quote_sold',
              description: `Job sold: ${quote.customer_name}`,
              timestamp: quote.quote_date,
              quoteNumber: quote.quote_number,
              quoteId: quote.id,
            });
          }
        }
      });
      
      activities.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      return activities.slice(0, 8);
    },
  });

  const { data: actionItems = [] } = useQuery({
    queryKey: ['finance-action-items'],
    queryFn: async () => {
      const [sold, soldPif, installers, credentials, subcontractors, vendors] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-quote_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-quote_date', 500),
        base44.entities.Installer.list(null, 2000).catch(() => []),
        base44.entities.VendorCredential.list(null, 2000).catch(() => []),
        base44.entities.Subcontractor.list('name', 500).catch(() => []),
        base44.entities.Vendor.list(null, 500).catch(() => []),
      ]);
      // Deactivated contractors are left out of the active action items.
      const inactiveOwners = inactiveOwnerKeys({ subcontractors, vendors, installers });
      const restricted = installers.filter((i) => i.is_restricted === true
        && !inactiveOwners.has(`installer:${i.id}`)
        && !(i.vendor_id && inactiveOwners.has(`vendor:${i.vendor_id}`)));
      const expired = credentials.filter((c) => c.status === 'Expired'
        && !isCredentialOwnedByInactive(c, inactiveOwners));
      const quotes = [...sold, ...soldPif];
      
      const items = [];
      
      const unsignedContracts = quotes.filter(q => 
        q.is_active !== false && !q.signed_contract_url && !q.customer_signature
      );
      if (unsignedContracts.length > 0) {
        items.push({
          type: 'urgent',
          title: 'Unsigned Contracts',
          count: unsignedContracts.length,
          description: 'Jobs sold but contracts not signed',
          path: '/signed-contracts',
          actionLabel: 'View Contracts',
        });
      }
      
      const overduePayments = quotes.filter(q => {
        if (!q.quote_date) return false;
        const daysSince = Math.floor((new Date() - new Date(q.quote_date)) / (1000 * 60 * 60 * 24));
        return daysSince > 30;
      });
      if (overduePayments.length > 0) {
        items.push({
          type: 'warning',
          title: 'Overdue Payments',
          count: overduePayments.length,
          description: 'Payments older than 30 days',
          path: '/payment-summary',
          actionLabel: 'Collect Payments',
          secondaryPath: '/overdue-payments',
          secondaryLabel: 'Overdue',
        });
      }
      
      if (restricted.length > 0) {
        items.push({
          type: 'urgent',
          title: 'Restricted Installers',
          count: restricted.length,
          description: 'Installers on payment hold',
          path: '/payment-holds',
          actionLabel: 'Resolve Holds',
        });
      }
      
      if (expired.length > 0) {
        items.push({
          type: 'warning',
          title: 'Expired Credentials',
          count: expired.length,
          description: 'Vendor credentials need renewal',
          path: '/payment-holds',
          actionLabel: 'Review Now',
          secondaryPath: '/subcontractors',
          secondaryLabel: 'Subcontractors',
        });
      }
      
      return items;
    },
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-foreground">Action Items</h3>
          <Badge variant="outline" className="text-xs">
            {actionItems.reduce((sum, item) => sum + item.count, 0)} total
          </Badge>
        </div>
        {actionItems.length > 0 ? (
          <div className="space-y-3">
            {actionItems.map((item, idx) => (
              <Card 
                key={idx} 
                className={`p-4 border-l-4 ${
                  item.type === 'urgent' ? 'border-l-rose-500 bg-rose-50/30' : 'border-l-amber-500 bg-amber-50/30'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-sm text-foreground">{item.title}</p>
                      <Badge className={`${item.type === 'urgent' ? 'bg-rose-600' : 'bg-amber-600'} text-white`}>
                        {item.count}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{item.description}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.secondaryPath && (
                      <Link to={item.secondaryPath}>
                        <Button size="sm" variant="outline" className="h-7 text-xs gap-1">
                          <Send className="w-3 h-3" />{item.secondaryLabel}
                        </Button>
                      </Link>
                    )}
                    <Link to={item.path}>
                      <Button size="sm" variant={item.type === 'urgent' ? 'destructive' : 'default'} className="h-7 text-xs gap-1">
                        <ExternalLink className="w-3 h-3" />{item.actionLabel || 'Review'}
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-muted-foreground">
            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
            <p className="text-sm">No action items required</p>
          </div>
        )}
      </Card>

      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-foreground">Recent Activity</h3>
          <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => navigate('/quotes')}>
            View All
          </Button>
        </div>
        {activities.length > 0 ? (
          <div>
            {activities.map((activity, idx) => (
              <ActivityItem key={idx} activity={activity} onClick={() => activity.quoteId && navigate(`/quote/${activity.quoteId}`)} />
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-muted-foreground">
            <Clock className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm">No recent activity</p>
          </div>
        )}
      </Card>
    </div>
  );
}