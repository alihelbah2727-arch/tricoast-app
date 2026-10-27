// SalesDashboard — tabs for quotes, leads, contracts, engagement, commission, and performance
import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import {
  UserCheck, FileText, FileSignature, Star,
  TrendingUp, Target, Zap, PhoneCall
} from 'lucide-react';
import { format } from 'date-fns';

import { Suspense } from 'react';
import { lazyRetry as lazy } from '@/lib/lazyRetry';
// Lazy-load tab content so visiting /sales only downloads the active tab's
// code — not all 7 tabs and their transitive dependencies at once.
const LeadsCRM = lazy(() => import('./LeadsCRM'));
const QuotesDashboard = lazy(() => import('./QuotesDashboard'));
const SignedContracts = lazy(() => import('./SignedContracts'));
const QuoteEngagementDashboard = lazy(() => import('./QuoteEngagementDashboard'));
const LeadPerformance = lazy(() => import('./LeadPerformance'));
const WinLossChart = lazy(() => import('@/components/sales/WinLossChart'));
const CommissionTracker = lazy(() => import('@/components/sales/CommissionTracker'));
const DashboardDailyBriefing = lazy(() => import('@/components/dashboard/DashboardDailyBriefing'));
const SalesQuickActions = lazy(() => import('@/components/sales/SalesQuickActions'));

const ALL_TABS = [
  { id: 'leads',        label: 'Leads',             icon: UserCheck,      roles: 'all' },
  { id: 'quotes',       label: 'Quotes',            icon: FileText,       roles: 'all' },
  { id: 'contracts',    label: 'Signed Contracts',  icon: FileSignature,  roles: 'all' },
  { id: 'engagement',   label: 'Quote Engagement',  icon: Star,           roles: 'all' },
  { id: 'commission',   label: 'My Commission',     icon: TrendingUp,     roles: ['user'] },
  { id: 'winloss',      label: 'Win / Loss',        icon: TrendingUp,     roles: ['admin', 'data_admin', 'sales_manager'] },
  { id: 'performance',  label: 'Lead Performance',  icon: TrendingUp,     roles: ['admin', 'data_admin', 'sales_manager'] },
];

export default function SalesDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const role = user?.role;
  const isSalesRep = role === 'user';
  const isAdmin = role === 'admin';
  const isSalesManager = role === 'sales_manager';
  const isDataAdmin = role === 'data_admin';

  const visibleTabs = ALL_TABS.filter(t => {
    if (t.roles === 'all') {
      if (isDataAdmin && ['contracts'].includes(t.id)) return false;
      return true;
    }
    if (Array.isArray(t.roles)) return t.roles.includes(role);
    return false;
  });

  const [activeTab, setActiveTab] = useState(visibleTabs[0]?.id || 'leads');

  // Honor a ?tab= deep link (e.g. the consultant Dashboard's "My Commission"
  // quick link → /sales?tab=commission) so the requested tab is preselected.
  const [searchParams] = useSearchParams();
  React.useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested && visibleTabs.some(t => t.id === requested) && requested !== activeTab) {
      setActiveTab(requested);
    }
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-0 -mt-1">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl font-bold">
            {(() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; })()}, {user?.full_name?.split(' ')[0] || 'there'} 👋
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">{format(new Date(), 'EEEE, MMMM d, yyyy')}</p>
        </div>
        <div className="flex items-center gap-2">
          {(isAdmin || isSalesManager) && (
            <Button variant="outline" onClick={() => navigate('/sales-manager')} className="gap-2">
              <Target className="w-4 h-4" />
              Manager Overview
            </Button>
          )}
          {(isDataAdmin || isAdmin) && (
            <Button variant="outline" onClick={() => navigate('/lead-automation')} className="gap-2">
              <Zap className="w-4 h-4" />
              Lead Automation
            </Button>
          )}
          <Button variant="outline" onClick={() => navigate('/ai-calling')} className="gap-2">
            <PhoneCall className="w-4 h-4" />
            AI Calling
          </Button>
        </div>
      </div>

      <div className="mb-5">
        <Suspense fallback={<div className="flex justify-center py-6"><div className="w-7 h-7 border-[3px] border-muted border-t-primary rounded-full animate-spin" /></div>}>
          <SalesQuickActions />
        </Suspense>
      </div>

      <Suspense fallback={<div className="flex justify-center py-12"><div className="w-7 h-7 border-[3px] border-muted border-t-primary rounded-full animate-spin" /></div>}>
        <DashboardDailyBriefing />
      </Suspense>

      {/* Tab Bar */}
      <div className="flex gap-1 flex-wrap border-b mb-6 pb-0">
        {visibleTabs.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${
                isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/40'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content — lazy-loaded per tab */}
      <div>
        <Suspense fallback={<div className="flex justify-center py-20"><div className="w-7 h-7 border-[3px] border-muted border-t-primary rounded-full animate-spin" /></div>}>
          {activeTab === 'leads'       && <LeadsCRM />}
          {activeTab === 'quotes'      && <QuotesDashboard />}
          {activeTab === 'contracts'   && <SignedContracts />}
          {activeTab === 'engagement'  && <QuoteEngagementDashboard />}
          {activeTab === 'commission'  && <CommissionTracker />}
          {activeTab === 'winloss'     && <WinLossChart />}
          {activeTab === 'performance' && <LeadPerformance />}
        </Suspense>
      </div>
    </div>
  );
}