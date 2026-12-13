// SalesDashboard — task-first hub: shared command strip, daily briefing + pipeline tabs
import React, { useState, Suspense, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { useLanguage } from '@/lib/LanguageContext';
import { firstNameOf } from '@/lib/displayName';
import {
  FileSignature, Star,
  TrendingUp, Target, Zap, PhoneCall, BarChart2, MapPin, Calendar, ChevronDown, ChevronUp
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
const SalesSearchField = lazy(() => import('@/components/sales/SalesSearchField'));
const SalesGlobalFilters = lazy(() => import('@/components/sales/SalesGlobalFilters'));

// Leads and Quotes are no longer tabs — the command strip's Lead/Quote scope
// toggle switches between those two record views. The tabs below are the
// secondary sales views that don't map to a raw record list.
const ALL_TABS = [
  { id: 'contracts',    label: 'Signed Contracts',  icon: FileSignature,  roles: 'all', scope: 'quote' },
  { id: 'engagement',   label: 'Quote Engagement',  icon: Star,           roles: 'all', scope: 'quote' },
  { id: 'commission',   label: 'My Commission',     icon: TrendingUp,     roles: ['user'], scope: null },
  { id: 'winloss',      label: 'Win / Loss',        icon: TrendingUp,     roles: ['admin', 'data_admin', 'sales_manager', 'consultant'], scope: 'lead' },
  { id: 'performance',  label: 'Lead Performance',  icon: TrendingUp,     roles: ['admin', 'data_admin', 'sales_manager'], scope: 'lead' },
  { id: 'analytics',    label: 'Analytics',         icon: BarChart2,      roles: ['admin', 'data_admin', 'sales_manager', 'consultant'], scope: 'lead' },
  { id: 'regions',      label: 'Regions',            icon: MapPin,         roles: ['admin', 'sales_manager'], scope: 'lead' },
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

export default function SalesDashboard() {
  const { user } = useAuth();
  const { label } = useLanguage();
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

  // Leads is the landing view — reps land on their lead pipeline and toggle to
  // Quotes when they need them.
  const [activeTab, setActiveTab] = useState('leads');
  // Persisted record-type scope ('lead' | 'quote') — drives which secondary
  // tabs are shown and which scope the command strip highlights. Clicking a
  // secondary tab changes `activeTab` but leaves `scope` intact so the tab
  // group for that record type stays visible.
  const [scope, setScope] = useState('lead');

  // The briefing stays expanded until the user collapses it; the choice is
  // remembered so a tab switch or reload never folds it back on its own.
  const [briefingOpen, setBriefingOpen] = useState(() => {
    try { return localStorage.getItem('sales-briefing-open') !== 'false'; } catch { return true; }
  });
  const toggleBriefing = () => setBriefingOpen(v => {
    const next = !v;
    try { localStorage.setItem('sales-briefing-open', String(next)); } catch { /* storage unavailable */ }
    return next;
  });

  // Global search + quick status filter live above the tabs so they filter the
  // active tab's list (leads or quotes) without first navigating into the tab.
  const [globalSearch, setGlobalSearch] = useState('');
  const [globalStatus, setGlobalStatus] = useState('All');
  // Broad lead-origin group (Meta, Home Depot, manual/imported, ...) — lead
  // scope only, and applied alongside the status quick-filters.
  const [globalSourceGroup, setGlobalSourceGroup] = useState('all');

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
      // Keep the Lead/Quote toggle in step with a deep-linked record view.
      if (requested === 'leads') setScope('lead');
      if (requested === 'quotes') setScope('quote');
    }
  }, [searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Selecting a search scope in the command strip switches the active tab so
  // the Quote/Lead toggle doubles as a record-type switcher, and records the
  // scope so the matching secondary tab group is shown.
  const handleScopeSelect = (scopeKey) => {
    setScope(scopeKey);
    setActiveTab(scopeKey === 'lead' ? 'leads' : 'quotes');
    // Crossing record types invalidates the term (a lead name means nothing in
    // the quote search), so start the new search clean.
    setGlobalSearch('');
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
  React.useEffect(() => {
    setGlobalStatus('All');
    setGlobalSourceGroup('all');
  }, [activeTab]);

  const greeting = label((() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; })());

  // Inline nav actions rendered next to the search bar (replaces the old
  // "More" dropdown). Role-gated the same way the dropdown was.
  const navActions = [];
  if (isAdmin || isSalesManager) navActions.push({ label: 'Manager Overview', icon: Target, onClick: () => navigate('/sales-manager') });
  if (isDataAdmin || isAdmin) navActions.push({ label: 'Lead Automation', icon: Zap, onClick: () => navigate('/lead-automation') });
  navActions.push({ label: 'AI Calling', icon: PhoneCall, onClick: () => navigate('/ai-calling') });

  return (
    <div className="exec-shell relative -mt-1 bg-[#fdfaf4] text-[#25231f]" style={{ fontFamily: FONT_STACK }}>
      {/* Hero — bright renovation photo with a soft white fade into the work surface */}
      <div className="absolute inset-x-0 top-0 h-[420px] z-0 overflow-hidden pointer-events-none" style={{ animation: 'salesfade 1.4s ease-out both' }}>
        <img src={HERO_IMG} alt="" className="w-full h-full object-cover" />
        <div className="sales-fade absolute inset-0" style={{ background: 'linear-gradient(180deg,rgba(253,250,244,0) 0%,rgba(253,250,244,.55) 35%,rgba(253,250,244,.92) 55%,#fdfaf4 68%)' }} />
      </div>

      <div className="relative px-4 md:px-6 lg:px-10 pt-8 pb-12 w-full">
        {/* Top: greeting + More */}
        <div className="relative z-40 flex flex-wrap items-end justify-between gap-3 mb-5" style={{ animation: 'salesrise .8s ease-out both' }}>
          <div className="relative inline-block px-4 py-3 rounded-[16px] sm:px-6" style={{ background: 'rgba(37,35,31,.5)' }}>
            <h1 className="text-[36px] leading-[1.05] font-extrabold tracking-[-.5px] text-white sm:text-[44px]">{label('Sales')}</h1>
            <p className="text-[15px] text-[#fdfaf4] mt-0.5">{label('Search once, then work the pipeline.')}</p>
          </div>
        </div>

        {/* Command strip — z-30 keeps the search dropdown above the briefing
            grid below, which otherwise wins because both rows use animate-rise
            (transform creates a stacking context). */}
        <div className="relative z-30 mb-4" style={{ animation: 'salesrise .8s .2s ease-out both' }}>
          <Suspense fallback={<PageLoader />}>
            <SalesQuickActions
              scope={scope}
              onScopeSelect={handleScopeSelect}
              navActions={navActions}
            />
            {globalScope && (
              <SalesGlobalFilters
                scope={globalScope}
                status={globalStatus}
                onStatusChange={setGlobalStatus}
                sourceGroup={globalSourceGroup}
                onSourceGroupChange={setGlobalSourceGroup}
              />
            )}
          </Suspense>
        </div>

        {/* Work area — the briefing collapses to one line, which gives the record
            list the full width so its status column is never cropped. */}
        <div
          className={`grid gap-6 items-start ${briefingOpen ? 'lg:grid-cols-[minmax(0,3fr)_9fr]' : 'grid-cols-1'}`}
          style={{ animation: 'salesrise .8s .35s ease-out both' }}
        >
          {/* Left: daily briefing (collapsible) */}
          <div className={`bg-white border border-[#f0e8db] rounded-[18px] shadow-[0_10px_30px_rgba(37,35,31,.08)] ${briefingOpen ? 'p-5 sm:p-7' : 'px-4 py-3 sm:px-5'}`}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className={`font-extrabold text-[#25231f] leading-tight ${briefingOpen ? 'text-2xl' : 'text-base'}`}>{label('Daily briefing')}</h2>
                <p className={briefingOpen ? 'text-sm text-[#6d675c] mb-4' : 'text-xs text-[#6d675c]'}>{greeting}, {firstNameOf(user?.full_name) || label('there')} 👋</p>
              </div>
              <button
                type="button"
                onClick={toggleBriefing}
                aria-expanded={briefingOpen}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] text-xs font-bold text-[#6d675c] hover:text-[#f35f20] hover:bg-[#f3ece0] transition-colors shrink-0"
              >
                {briefingOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                {label(briefingOpen ? 'Minimize' : 'Expand')}
              </button>
            </div>
            {briefingOpen && (
              <div className="border-t border-[#f0e8db] pt-4">
                <Suspense fallback={<PageLoader />}>
                  <DashboardDailyBriefing />
                </Suspense>
              </div>
            )}
          </div>

          {/* Right: tabs + search + work */}
          <div className="min-w-0">
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 border-b border-[#f0e8db] mb-4 md:flex-wrap md:overflow-visible md:px-0">
              {shownTabs.map(tab => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2.5 -mb-px border-0 border-b-[3px] rounded-t-[10px] text-[13px] font-bold transition-[color,background-color,border-color] sm:gap-2 sm:px-4 sm:py-3 sm:text-sm ${
                      isActive
                        ? 'text-[#f35f20] border-[#f35f20]'
                        : 'text-[#6d675c] border-transparent hover:text-[#25231f] hover:bg-[#f3ece0]'
                    } focus-visible:outline-2 focus-visible:outline focus-visible:outline-[#f35f20] focus-visible:outline-offset-[-2px]`}
                  >
                    <Icon className="w-4 h-4" />
                    {label(tab.label)}
                  </button>
                );
              })}
            </div>

            {/* Search sits directly above the list it filters */}
            {globalScope && (
              <div className="relative z-20 mb-3">
                <Suspense fallback={<PageLoader />}>
                  <SalesSearchField
                    scope={globalScope}
                    value={globalSearch}
                    onChange={setGlobalSearch}
                  />
                </Suspense>
              </div>
            )}

            <Suspense fallback={<TabLoader />}>
              {activeTab === 'leads'       && <LeadsCRM hideSearch externalSearch={globalSearch} externalStatus={globalStatus} externalSourceGroup={globalSourceGroup} />}
              {activeTab === 'quotes'      && <QuotesDashboard hideSearch openInline externalSearch={globalSearch} externalStatus={globalStatus} />}
              {activeTab === 'contracts'   && <SignedContracts />}
              {activeTab === 'engagement'  && <QuoteEngagementDashboard />}
              {activeTab === 'commission'  && <CommissionTracker />}
              {activeTab === 'winloss'     && <WinLossChart />}
              {activeTab === 'performance' && <LeadPerformance />}
              {activeTab === 'analytics'   && <LeadsCRM hideSearch forcedView="analytics" externalSearch={globalSearch} externalStatus={globalStatus} externalSourceGroup={globalSourceGroup} />}
              {activeTab === 'regions'      && <LeadsCRM hideSearch forcedView="regions" externalSearch={globalSearch} externalStatus={globalStatus} externalSourceGroup={globalSourceGroup} />}
              {activeTab === 'calendar'    && <LeadsCRM hideSearch forcedView="calendar" externalSearch={globalSearch} externalStatus={globalStatus} externalSourceGroup={globalSourceGroup} />}
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}