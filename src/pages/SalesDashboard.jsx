// SalesDashboard — task-first hub: shared command strip, daily briefing + pipeline tabs
import React, { useState, Suspense, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import {
  FileSignature, Star,
  TrendingUp, Target, Zap, PhoneCall, ChevronDown, BarChart2, MapPin, Calendar
} from 'lucide-react';
import { lazyRetry as lazy } from '@/lib/lazyRetry';

// Lazy-load tab content so visiting /sales only downloads the active tab's code.
const LeadsCRM = lazy(() => import('./LeadsCRM'));
const QuotesDashboard = lazy(() => import('./QuotesDashboard'));
const SignedContracts = lazy(() => import('./SignedContracts'));
const QuoteEngagementDashboard = lazy(() => import('./QuoteEngagementDashboard'));
const LeadPerformance = lazy(() => import('./LeadPerformance'));
const WinLossChart = lazy(() => import('@/components/sales/WinLossChart'));
const CommissionTracker = lazy(() => import('@/components/sales/CommissionTracker'));
const DashboardDailyBriefing = lazy(() => import('@/components/dashboard/DashboardDailyBriefing'));
const SalesQuickActions = lazy(() => import('@/components/sales/SalesQuickActions'));
const SalesGlobalFilters = lazy(() => import('@/components/sales/SalesGlobalFilters'));

// Leads and Quotes are no longer tabs — the command strip's Lead/Quote scope
// toggle switches between those two record views. The tabs below are the
// secondary sales views that don't map to a raw record list.
const ALL_TABS = [
  { id: 'contracts',    label: 'Signed Contracts',  icon: FileSignature,  roles: 'all', scope: 'quote' },
  { id: 'engagement',   label: 'Quote Engagement',  icon: Star,           roles: 'all', scope: 'quote' },
  { id: 'commission',   label: 'My Commission',     icon: TrendingUp,     roles: ['user'], scope: null },
  { id: 'winloss',      label: 'Win / Loss',        icon: TrendingUp,     roles: ['admin', 'data_admin', 'sales_manager'], scope: 'lead' },
  { id: 'performance',  label: 'Lead Performance',  icon: TrendingUp,     roles: ['admin', 'data_admin', 'sales_manager'], scope: 'lead' },
  { id: 'analytics',    label: 'Analytics',         icon: BarChart2,      roles: ['admin', 'data_admin', 'sales_manager'], scope: 'lead' },
  { id: 'regions',      label: 'Regions',            icon: MapPin,         roles: ['admin'], scope: 'lead' },
  { id: 'calendar',     label: 'Calendar',          icon: Calendar,       roles: ['admin', 'data_admin', 'sales_manager'], scope: 'lead' },
];

const HERO_IMG = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/3eec0d704_generated_b43f1efe.jpg';
const FONT_STACK = '"Avenir Next","Nunito","Segoe UI",system-ui,sans-serif';

function PageLoader() {
  return <div className="flex justify-center py-6"><div className="w-7 h-7 border-[3px] border-[#ddd4c7] border-t-[#e65f2e] rounded-full animate-spin" /></div>;
}
function TabLoader() {
  return <div className="flex justify-center py-20"><div className="w-7 h-7 border-[3px] border-[#ddd4c7] border-t-[#e65f2e] rounded-full animate-spin" /></div>;
}

function MoreMenu({ items }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="inline-flex items-center gap-2 px-[18px] py-2.5 border border-[#f0e8db] rounded-xl bg-white font-bold text-sm text-[#25231f] transition-[box-shadow,color,background] hover:shadow-[0_8px_20px_rgba(37,35,31,.16)] hover:text-[#f35f20] active:bg-[#fdeee6] focus-visible:outline-2 focus-visible:outline focus-visible:outline-[#f35f20] focus-visible:outline-offset-2"
      >
        More
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-60 bg-white border border-[#ddd4c7] rounded-xl shadow-[0_12px_30px_rgba(37,35,31,.12)] p-1.5 z-50">
          {items.map((it, i) => {
            const Icon = it.icon;
            return (
              <button
                key={i}
                type="button"
                onClick={() => { setOpen(false); it.onClick(); }}
                className="w-full inline-flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-bold text-[#25231f] hover:bg-[#fdeee6] hover:text-[#f35f20] transition-colors"
              >
                <Icon className="w-4 h-4" />
                {it.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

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

  // Default to the Leads record view (driven by the scope toggle, not a tab).
  const [activeTab, setActiveTab] = useState('leads');
  // Persisted record-type scope ('lead' | 'quote') — drives which secondary
  // tabs are shown and which scope the command strip highlights. Clicking a
  // secondary tab changes `activeTab` but leaves `scope` intact so the tab
  // group for that record type stays visible.
  const [scope, setScope] = useState('lead');

  // Global search + quick status filter live above the tabs so they filter the
  // active tab's list (leads or quotes) without first navigating into the tab.
  const [globalSearch, setGlobalSearch] = useState('');
  const [globalStatus, setGlobalStatus] = useState('All');

  // The global quick-filter strip only applies to the Lead/Quote record views
  // (the scope-toggle views). The secondary tabs have their own filtering UI.
  const globalScope = ['leads', 'analytics', 'regions', 'calendar'].includes(activeTab) ? 'lead'
    : activeTab === 'quotes' ? 'quote'
    : null;

  // Honor a ?tab= deep link (e.g. the consultant Dashboard's "My Commission"
  // quick link → /sales?tab=commission) so the requested tab is preselected.
  const [searchParams] = useSearchParams();
  React.useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested && requested !== activeTab && (requested === 'leads' || requested === 'quotes' || visibleTabs.some(t => t.id === requested))) {
      setActiveTab(requested);
    }
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Selecting a search scope in the command strip switches the active tab so
  // the Quote/Lead toggle doubles as a record-type switcher, and records the
  // scope so the matching secondary tab group is shown.
  const handleScopeSelect = (scopeKey) => {
    setScope(scopeKey);
    setActiveTab(scopeKey === 'lead' ? 'leads' : 'quotes');
  };

  // Secondary tabs shown follow the active record-type scope: lead scope shows
  // Win/Loss + Lead Performance, quote scope shows Signed Contracts + Quote
  // Engagement. "My Commission" (scope: null) always shows for sales reps.
  const shownTabs = visibleTabs.filter(t => t.scope === null || t.scope === scope);

  // Reset the global status quick-filter when switching tabs so a selection
  // made on the Leads tab doesn't silently carry over to Quotes (the two use
  // different status vocabularies). The search term is intentionally preserved
  // across tab switches — a rep often searches for the same customer across
  // both record types.
  React.useEffect(() => { setGlobalStatus('All'); }, [activeTab]);

  const greeting = (() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; })();

  const moreItems = [];
  if (isAdmin || isSalesManager) moreItems.push({ label: 'Manager Overview', icon: Target, onClick: () => navigate('/sales-manager') });
  if (isDataAdmin || isAdmin) moreItems.push({ label: 'Lead Automation', icon: Zap, onClick: () => navigate('/lead-automation') });
  moreItems.push({ label: 'AI Calling', icon: PhoneCall, onClick: () => navigate('/ai-calling') });

  return (
    <div className="relative -mt-1 bg-[#fdfaf4] text-[#25231f]" style={{ fontFamily: FONT_STACK }}>
      {/* Hero — bright renovation photo with a soft white fade into the work surface */}
      <div className="absolute inset-x-0 top-0 h-[420px] z-0 overflow-hidden pointer-events-none" style={{ animation: 'salesfade 1.4s ease-out both' }}>
        <img src={HERO_IMG} alt="" className="w-full h-full object-cover" />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg,rgba(253,250,244,0) 0%,rgba(253,250,244,.55) 35%,rgba(253,250,244,.92) 55%,#fdfaf4 68%)' }} />
      </div>

      <div className="relative px-4 md:px-6 lg:px-10 pt-8 pb-12 w-full">
        {/* Top: greeting + More */}
        <div className="relative z-20 flex flex-wrap items-end justify-between gap-3 mb-5" style={{ animation: 'salesrise .8s ease-out both' }}>
          <div className="relative inline-block px-6 py-3 rounded-[16px]" style={{ background: 'rgba(37,35,31,.5)' }}>
            <h1 className="text-[44px] leading-[1.05] font-extrabold tracking-[-.5px] text-white">Sales</h1>
            <p className="text-[15px] text-[#fdfaf4] mt-0.5">Search once, then work the pipeline.</p>
          </div>
          {moreItems.length > 0 && <MoreMenu items={moreItems} />}
        </div>

        {/* Command strip — z-30 keeps the search dropdown above the briefing
            grid below, which otherwise wins because both rows use animate-rise
            (transform creates a stacking context). */}
        <div className="relative z-30 mb-6" style={{ animation: 'salesrise .8s .2s ease-out both' }}>
          <Suspense fallback={<PageLoader />}>
            <SalesQuickActions
              activeTab={activeTab}
              scope={scope}
              searchValue={globalSearch}
              onSearchChange={setGlobalSearch}
              onScopeSelect={handleScopeSelect}
            />
            {globalScope && (
              <SalesGlobalFilters
                scope={globalScope}
                status={globalStatus}
                onStatusChange={setGlobalStatus}
              />
            )}
          </Suspense>
        </div>

        {/* Two-column work area */}
        <div className="grid lg:grid-cols-[minmax(0,5fr)_7fr] gap-6 items-start" style={{ animation: 'salesrise .8s .35s ease-out both' }}>
          {/* Left: daily briefing */}
          <div className="bg-white border border-[#f0e8db] rounded-[18px] shadow-[0_10px_30px_rgba(37,35,31,.08)] p-7">
            <h2 className="text-2xl font-extrabold text-[#25231f] leading-tight">Daily briefing</h2>
            <p className="text-sm text-[#6d675c] mb-4">{greeting}, {user?.full_name?.split(' ')[0] || 'there'} 👋</p>
            <div className="border-t border-[#f0e8db] pt-4">
              <Suspense fallback={<PageLoader />}>
                <DashboardDailyBriefing />
              </Suspense>
            </div>
          </div>

          {/* Right: tabs + work */}
          <div className="min-w-0">
            <div className="flex gap-1.5 flex-wrap border-b border-[#f0e8db] mb-6">
              {shownTabs.map(tab => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-2 px-4 py-3 -mb-px border-0 border-b-[3px] rounded-t-[10px] text-sm font-bold transition-[color,background-color,border-color] ${
                      isActive
                        ? 'text-[#f35f20] border-[#f35f20]'
                        : 'text-[#6d675c] border-transparent hover:text-[#25231f] hover:bg-[#f3ece0]'
                    } focus-visible:outline-2 focus-visible:outline focus-visible:outline-[#f35f20] focus-visible:outline-offset-[-2px]`}
                  >
                    <Icon className="w-4 h-4" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <Suspense fallback={<TabLoader />}>
              {activeTab === 'leads'       && <LeadsCRM hideSearch externalSearch={globalSearch} externalStatus={globalStatus} />}
              {activeTab === 'quotes'      && <QuotesDashboard hideSearch openInline externalSearch={globalSearch} externalStatus={globalStatus} />}
              {activeTab === 'contracts'   && <SignedContracts />}
              {activeTab === 'engagement'  && <QuoteEngagementDashboard />}
              {activeTab === 'commission'  && <CommissionTracker />}
              {activeTab === 'winloss'     && <WinLossChart />}
              {activeTab === 'performance' && <LeadPerformance />}
              {activeTab === 'analytics'   && <LeadsCRM hideSearch forcedView="analytics" externalSearch={globalSearch} externalStatus={globalStatus} />}
              {activeTab === 'regions'      && <LeadsCRM hideSearch forcedView="regions" externalSearch={globalSearch} externalStatus={globalStatus} />}
              {activeTab === 'calendar'    && <LeadsCRM hideSearch forcedView="calendar" externalSearch={globalSearch} externalStatus={globalStatus} />}
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}