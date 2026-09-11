import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useNavigationGuard } from '@/lib/NavigationGuardContext';
import {   LayoutDashboard, ShieldCheck, Users, UserCheck, Menu, X, LogOut, Settings, BarChart2, FileText, UserCircle, HardHat, AlertTriangle, DollarSign, CalendarClock, CalendarDays, PackageSearch, FileSignature, BellRing, ChevronDown, Package, Mail, Images, BookOpen, UserCog, ArrowLeft, Headphones, UsersRound, Webhook, UserX, Sun, Moon,   Workflow, MessageSquare } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import NotificationBell from '@/components/NotificationBell';
import WhatsNewPopover from '@/components/WhatsNewPopover';
import RoleSwitcher from '@/components/RoleSwitcher';
import SearchPopover from '@/components/SearchPopover';
import { CommentSidebarProvider } from '@/lib/CommentSidebarContext';
import CommentSidebar from '@/components/CommentSidebar';
import AIAssistantWidget from '@/components/AIAssistantWidget';
import ReadOnlySystemBanner from '@/components/ReadOnlySystemBanner';
import AnimatedOutlet from '@/components/AnimatedOutlet';
import MobileTabBar from '@/components/MobileTabBar';
import { useReadOnlyMode } from '@/lib/useReadOnlyMode';
import { useTheme } from '@/lib/useTheme';

// Nav groups definition — each group can be a direct link or a dropdown
const NAV_GROUPS = [
  { type: 'link', path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { type: 'link', path: '/messages', label: 'Messages', icon: MessageSquare },
  { type: 'link', path: '/master-calendar', label: 'Calendar', icon: CalendarDays, masterCalendar: true },
  { type: 'link', path: '/sales', label: 'Sales', icon: UserCheck },
  {
    type: 'dropdown', label: 'Operations', icon: PackageSearch,
    schedulingOrPOOrAdmin: true, hideFromSalesRep: true,
    items: [
      { path: '/operations', label: 'Ops Dashboard', icon: PackageSearch },
      { path: '/lead-automation', label: 'Lead Automation', icon: Workflow, adminOrDataAdmin: true },
      { path: '/scheduling', label: 'Scheduling Hub', icon: CalendarClock },
      { path: '/purchasing', label: 'Purchasing Hub', icon: PackageSearch },
      { path: '/project-manager', label: 'Project Manager', icon: UserCog },
    ],
  },
  { type: 'link', path: '/approvals', label: 'Approvals', icon: ShieldCheck, adminOrEstimator: true },
  { type: 'link', path: '/finance', label: 'Finance Hub', icon: DollarSign, adminOrFinance: true },
  {
    type: 'dropdown', label: 'Admin', icon: Settings, adminOnly: true,
    items: [
      { path: '/users', label: 'Users', icon: Users },
      { path: '/reassignment-tool', label: 'Reassignment Tool', icon: UserX },
      { path: '/support-tickets', label: 'Support Tickets', icon: Headphones },
      { path: '/email-logs', label: 'Email Logs', icon: Mail },
      { path: '/settings', label: 'Settings', icon: Settings },
      { path: '/settings?tab=notifications', label: 'Notifications', icon: BellRing },
      { path: '/system-docs', label: 'SOPs', icon: BookOpen },
      { path: '/hd-intake', label: 'HD Lead Intake', icon: Webhook },
      { path: '/support', label: 'Support', icon: Headphones },
    ],
  },
  { type: 'link', path: '/hr', label: 'HR Portal', icon: UserCog, adminOrDataAdminOrFinance: true },
  { type: 'link', path: '/contractor-dashboard', label: 'My Work', icon: HardHat, contractorOnly: true },
  { type: 'link', path: '/email-logs', label: 'Email Logs', icon: Mail, hideFromAdmin: true, hideFromContractor: true },
  { type: 'link', path: '/support', label: 'Support', icon: Headphones, hideFromAdmin: true },
  { type: 'link', path: '/profile', label: 'My Profile', icon: UserCircle },
];

function SalesKpiBadges({ counts }) {
  const { aging = 0, sent = 0, materials = 0 } = counts || {};
  const pills = [
    { key: 'aging', count: aging, color: 'bg-orange-500', title: 'Aging quotes (idle 14+ days)' },
    { key: 'sent', count: sent, color: 'bg-blue-500', title: 'Contracts awaiting customer signature' },
    { key: 'materials', count: materials, color: 'bg-amber-500', title: 'Pending material orders' },
  ].filter(p => p.count > 0);
  if (pills.length === 0) return null;
  return (
    <span className="ml-auto flex items-center gap-1">
      {pills.map(p => (
        <span key={p.key} title={p.title} className={`inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full ${p.color} text-white text-[10px] font-bold leading-none`}>
          {p.count > 9 ? '9+' : p.count}
        </span>
      ))}
    </span>
  );
}

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { checkGuard } = useNavigationGuard();
  const readOnlyState = useReadOnlyMode();
  const { theme, toggle: toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSalesManager, setIsSalesManager] = useState(false);
  const [isScheduling, setIsScheduling] = useState(false);
  const [isPOOrderer, setIsPOOrderer] = useState(false);
  const [isContractor, setIsContractor] = useState(false);
  const [isSubcontractor, setIsSubcontractor] = useState(false);
  const [isFinance, setIsFinance] = useState(false);
  const [isProjectManager, setIsProjectManager] = useState(false);
  const [isDataAdmin, setIsDataAdmin] = useState(false);
  const [isContractAdmin, setIsContractAdmin] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [managedRegions, setManagedRegions] = useState([]);
  const dropdownRefs = useRef({});
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0 });

  // Unread mentions + comments — drives the Messages nav link badge.
  const { data: messagesUnread = [] } = useQuery({
    queryKey: ['messages-unread-count', userEmail],
    queryFn: () => base44.entities.Notification.filter(
      { user_email: userEmail, read: false, type: { $in: ['mention', 'comment'] } },
      '-created_date',
      50
    ),
    enabled: !!userEmail,
    staleTime: 30000,
    refetchInterval: 60000,
  });

  // Sales Manager nav-link KPI badges — mirror the Manager Overview tab counts
  // (aging quotes, contracts awaiting signature, pending materials). Reuses the
  // dashboard's query keys so the data is shared when a manager opens Manager
  // Overview, avoiding a duplicate fetch. Only fetched for admin/sales_manager.
  const canSeeSalesKpis = isAdmin || isSalesManager;
  const { data: salesNavQuotes = [] } = useQuery({
    queryKey: ['sales-mgr-quotes'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 2000),
    enabled: canSeeSalesKpis,
    staleTime: 60000,
    refetchInterval: 120000,
  });
  const { data: salesNavMaterialOrders = [] } = useQuery({
    queryKey: ['sales-mgr-material-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
    enabled: canSeeSalesKpis,
    staleTime: 60000,
    refetchInterval: 120000,
  });
  const isSalesManagerWithRegionsNav = isSalesManager && managedRegions.length > 0;
  const inManagerRegionNav = (region) => !isSalesManagerWithRegionsNav || managedRegions.includes(region);
  const salesKpiCounts = useMemo(() => {
    if (!canSeeSalesKpis) return { aging: 0, sent: 0, materials: 0 };
    const now = Date.now();
    const aging = salesNavQuotes.filter(q => {
      if (['Sold', 'Sold Paid in Full', 'Merged'].includes(q.status)) return false;
      if (!inManagerRegionNav(q.region)) return false;
      return (now - new Date(q.updated_date || q.created_date || 0).getTime()) > 14 * 24 * 60 * 60 * 1000;
    }).length;
    const sent = salesNavQuotes.filter(q =>
      ['Sold', 'Sold Paid in Full'].includes(q.status) &&
      inManagerRegionNav(q.region) &&
      q.rep_signature && !q.customer_signature && !q.signed_contract_url
    ).length;
    const materials = salesNavMaterialOrders.filter(o => o.status !== 'Complete').length;
    return { aging, sent, materials };
  }, [salesNavQuotes, salesNavMaterialOrders, canSeeSalesKpis, isSalesManagerWithRegionsNav, managedRegions]);

  // Guarded navigation — checks if any page has registered an unsaved-changes guard
  const guardedNavigate = (path) => {
    if (checkGuard(path)) {
      navigate(path);
    }
    // if guard returns false, it handled showing the dialog itself
  };

  useEffect(() => {
    base44.auth.me().then(u => {
      setIsAdmin(u?.role === 'admin');
      setIsSalesManager(u?.role === 'sales_manager');
      setIsScheduling(u?.role === 'scheduling');
      setIsPOOrderer(u?.role === 'po_orderer');
      setIsContractor(u?.role === 'contractor');
      setIsSubcontractor(u?.role === 'subcontractor');
      setIsFinance(u?.role === 'finance');
      setIsProjectManager(u?.role === 'project_manager');
      setIsDataAdmin(u?.role === 'data_admin');
      setIsContractAdmin(u?.role === 'contract_admin');
      setUserEmail(u?.email || '');
      setManagedRegions(Array.isArray(u?.managed_regions) ? u.managed_regions : []);
      if (u && !u.first_sign_in_date) {
        base44.functions.invoke('recordFirstSignIn', {}).catch(() => {});
      }
      if (u?.role === 'data_admin' && window.location.pathname === '/') navigate('/');
    });
  }, []);

  useEffect(() => {
    const handler = (e) => {
      const clickedInsideAny = Object.values(dropdownRefs.current).some(ref => ref && ref.contains(e.target));
      if (!clickedInsideAny) setOpenDropdown(null);
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  const isUser = !isAdmin && !isScheduling && !isPOOrderer && !isContractor && !isSubcontractor && !isFinance && !isProjectManager && !isDataAdmin && !isContractAdmin;
  const isConsultant = isUser && !isSalesManager;

  const filterItem = (item) => {
    if (!item) return false;
    if (item.masterCalendar) {
      if (isContractor || isSubcontractor) return false;
      if (isConsultant || isSalesManager) return true;
      if (isUser) return false;
      return true;
    }
    if (item.adminOnly && !isAdmin) return false;
    if (item.hideFromAdmin && isAdmin) return false;
    if (item.hideFromContractor && (isContractor || isSubcontractor)) return false;
    if (item.adminOrDataAdmin && !isAdmin && !isDataAdmin) return false;
    if (item.adminOrDataAdminOrFinance && !isAdmin && !isDataAdmin && !isFinance && !isContractAdmin) return false;
    if (item.contractorOnly && !isContractor && !isSubcontractor) return false;
    if (item.schedulingOrAdmin && !isScheduling && !isAdmin) return false;
    if (item.schedulingOrPOOrAdmin && !isScheduling && !isPOOrderer && !isAdmin && !isFinance && !isDataAdmin && !isContractAdmin) return false;
    if (item.adminOrSalesManager && !isAdmin && !isSalesManager) return false;
    if (item.hideFromSalesRep && isUser) return false;
    if (item.hideFromNonSalesAndAdmin && !isUser && !isAdmin && !isSalesManager) return false;
    if (item.adminOrEstimator && isUser && !isSalesManager && !isScheduling) return false;
    if (isPOOrderer && item.path && !['/', '/messages', '/purchasing', '/material-orders', '/materials-status', '/subcontractors', '/vendors', '/rough-materials-advisor', '/profile', '/support'].includes(item.path)) return false;
    if (isScheduling && item.path && !['/', '/messages', '/operations', '/scheduling', '/contractor-report', '/sales-reps', '/material-orders', '/customers', '/materials-status', '/profile', '/support', '/email-logs', '/quotes'].includes(item.path)) return false;
    if (isContractor && item.path && !['/', '/contractor-dashboard', '/messages', '/profile', '/support'].includes(item.path)) return false;
    if (isSubcontractor && item.path && !['/', '/contractor-dashboard', '/messages', '/profile', '/support'].includes(item.path)) return false;
    if (isFinance && item.path && !['/', '/messages', '/finance', '/contractor-report', '/subcontractors', '/vendors', '/operations', '/profile', '/reporting', '/support', '/payment-summary', '/payment-alerts', '/payment-holds', '/signed-contracts', '/overdue-payments', '/subcontractor-payments', '/invoice-reconciliation', '/receipts', '/po-tracking', '/email-logs', '/system-docs', '/hr'].includes(item.path)) return false;
    if (isContractAdmin && item.path && !['/', '/messages', '/finance', '/contractor-report', '/subcontractors', '/vendors', '/operations', '/profile', '/support', '/payment-summary', '/payment-alerts', '/payment-holds', '/signed-contracts', '/overdue-payments', '/subcontractor-payments', '/invoice-reconciliation', '/receipts', '/po-tracking', '/email-logs', '/system-docs', '/hr'].includes(item.path)) return false;
    if (isDataAdmin && item.path && !['/subcontractors', '/vendors', '/leads', '/customers', '/hr', '/profile', '/operations', '/support', '/rough-materials-advisor', '/quote-engagement', '/scheduling', '/lead-automation', '/messages', '/'].includes(item.path)) return false;
    if (isSalesManager && item.path && !['/sales', '/leads', '/customers', '/quotes', '/quote-engagement', '/sales-reps', '/sales-manager', '/approvals', '/profile', '/support', '/email-logs', '/messages', '/master-calendar', '/'].includes(item.path)) return false;
    if (isProjectManager && item.path && !['/', '/messages', '/master-calendar', '/project-manager', '/profile', '/support'].includes(item.path)) return false;
    if (isUser && !isSalesManager && !isContractor && !isSubcontractor && item.path && !['/', '/sales', '/leads', '/customers', '/quotes', '/messages', '/profile', '/support', '/email-logs'].includes(item.path)) return false;
    return true;
  };

  const visibleGroups = NAV_GROUPS
    .filter(group => {
      if (group.adminOnly && !isAdmin) return false;
      if (group.adminOrDataAdmin && !isAdmin && !isDataAdmin) return false;
      if (group.adminOrDataAdminOrFinance && !isAdmin && !isDataAdmin && !isFinance) return false;
      if (group.adminOrFinance && !isAdmin && !isFinance && !isContractAdmin) return false;
      if (group.adminOrSalesManager && !isAdmin && !isSalesManager) return false;
      if (group.hideFromSalesRep && isUser) return false;
      if (group.type === 'dropdown') return group.items.filter(filterItem).length > 0;
      return filterItem(group);
    })
    .map(group => group.type === 'dropdown' ? { ...group, items: group.items.filter(filterItem) } : group);

  const NavLink = ({ path, className, onClick, children }) => {
    const active = location.pathname === path;
    return (
      <button
        aria-current={active ? 'page' : undefined}
        className={className}
        onClick={() => {
          onClick?.();
          guardedNavigate(path);
        }}
      >
        {children}
      </button>
    );
  };

  const isReadOnlyActive = !!readOnlyState.active;

  return (
    <CommentSidebarProvider>
      <div className="min-h-screen bg-background flex flex-col">

        {/* Top Navigation Bar */}
        <header className="print-hide fixed top-0 left-0 right-0 z-40 bg-secondary text-secondary-foreground shadow-md h-14 flex items-center gap-2" style={{ paddingTop: 'env(safe-area-inset-top)', paddingLeft: 'calc(env(safe-area-inset-left) + 1rem)', paddingRight: 'calc(env(safe-area-inset-right) + 1rem)', boxSizing: 'content-box' }}>
          {/* Logo */}
          <NavLink path="/" className="flex-shrink-0 mr-4 text-left">
            <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight whitespace-nowrap">
              <span className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-primary/10 ring-1 ring-primary/20 shadow-sm">
                <img src="https://static.wixstatic.com/media/46ea91_10e569c1e9634be4a5d6ed39ca7d6266~mv2.png" alt="Tri Coast" className="h-6 w-auto brightness-0 invert" />
                <span className="text-primary tracking-wider">OS</span>
              </span>
            </h1>
          </NavLink>

          {/* Desktop Nav Items */}
          <nav className="hidden lg:flex items-center gap-1">
            {visibleGroups.map((group, idx) => {
              if (group.type === 'link') {
                const active = location.pathname === group.path;
                return (
                  <NavLink
                    key={group.path}
                    path={group.path}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all whitespace-nowrap ${
                      active
                        ? 'bg-primary text-primary-foreground shadow shadow-primary/25'
                        : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                    }`}
                  >
                    <group.icon className="w-4 h-4 shrink-0" />
                    {group.path !== '/messages' && group.label}
                    {group.path === '/messages' && messagesUnread.length > 0 && (
                      <span className="ml-1 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold leading-none">
                        {messagesUnread.length}
                      </span>
                    )}
                    {group.path === '/sales' && (isAdmin || isSalesManager) && (
                      <SalesKpiBadges counts={salesKpiCounts} />
                    )}
                  </NavLink>
                );
              }

              const isActive = group.items.some(i => i.path === location.pathname);
              const isOpen = openDropdown === idx;
              return (
                <div key={group.label} ref={el => dropdownRefs.current[idx] = el} className="relative">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isOpen) {
                        const rect = dropdownRefs.current[idx]?.getBoundingClientRect();
                        setDropdownPos({ top: rect ? rect.bottom + 4 : 0, left: rect ? rect.left : 0 });
                      }
                      setOpenDropdown(isOpen ? null : idx);
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-primary text-primary-foreground shadow shadow-primary/25'
                        : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                    }`}
                  >
                    <group.icon className="w-4 h-4 shrink-0" />
                    {group.label}
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && createPortal(
                    <div style={{ position: 'fixed', top: dropdownPos.top, left: dropdownPos.left, zIndex: 99999 }}
                      className="w-52 bg-white border border-gray-200 rounded-lg shadow-2xl py-1"
                    >
                      {group.items.map(item => {
                        const active = location.pathname === item.path;
                        return (
                          <NavLink
                            key={item.path}
                            path={item.path}
                            onClick={() => setOpenDropdown(null)}
                            className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition-all ${
                              active ? 'bg-primary text-white' : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                            }`}
                          >
                            <item.icon className="w-4 h-4 shrink-0" />
                            {item.label}
                          </NavLink>
                        );
                      })}
                    </div>,
                    document.body
                  )}
                </div>
              );
            })}
          </nav>

          {/* Right side actions */}
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden md:block">
              <SearchPopover />
            </div>
            <NotificationBell userEmail={userEmail} />
            <WhatsNewPopover />
            <button
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              className="p-1.5 rounded-md text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-all"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <RoleSwitcher />
            <button
              onClick={() => base44.auth.logout()}
              className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
            <button className="lg:hidden p-1.5 rounded-md hover:bg-sidebar-accent" onClick={() => setMobileOpen(v => !v)}>
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {/* Read-only mode system banner — pinned below the fixed header when active */}
        <ReadOnlySystemBanner state={readOnlyState} />

        {/* Mobile dropdown menu */}
        {mobileOpen && (
          <div className="print-hide lg:hidden fixed inset-0 z-30 bg-black/50 pt-14" onClick={() => setMobileOpen(false)}>
            <div className="bg-secondary w-full shadow-xl py-2 max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
              {visibleGroups.map((group) => (
                group.type === 'link' ? (
                  <NavLink
                    key={group.path}
                    path={group.path}
                    onClick={() => setMobileOpen(false)}
                    className={`w-full flex items-center gap-3 px-5 py-3 text-sm font-medium transition-all ${
                      location.pathname === group.path
                        ? 'bg-primary text-primary-foreground'
                        : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                    }`}
                  >
                    <group.icon className="w-4 h-4" />
                    {group.label}
                    {group.path === '/messages' && messagesUnread.length > 0 && (
                      <span className="ml-auto inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold leading-none">
                        {messagesUnread.length}
                      </span>
                    )}
                    {group.path === '/sales' && (isAdmin || isSalesManager) && (
                      <SalesKpiBadges counts={salesKpiCounts} />
                    )}
                  </NavLink>
                ) : (
                  <div key={group.label}>
                    <div className="px-5 py-2 text-xs font-semibold text-sidebar-foreground/40 uppercase tracking-wider mt-1">
                      {group.label}
                    </div>
                    {group.items.map(item => (
                      <NavLink
                        key={item.path}
                        path={item.path}
                        onClick={() => setMobileOpen(false)}
                        className={`w-full flex items-center gap-3 px-7 py-2.5 text-sm font-medium transition-all ${
                          location.pathname === item.path
                            ? 'bg-primary text-primary-foreground'
                            : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                        }`}
                      >
                        <item.icon className="w-4 h-4" />
                        {item.label}
                      </NavLink>
                    ))}
                  </div>
                )
              ))}
              <button
                onClick={() => base44.auth.logout()}
                className="flex items-center gap-3 px-5 py-3 text-sm font-medium text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all w-full border-t border-sidebar-border mt-1"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        )}

        {/* Main content */}
        <main
          className="flex-1"
          style={{ paddingTop: `calc(3.5rem + env(safe-area-inset-top)${isReadOnlyActive ? ' + 2.5rem' : ''})` }}
        >
          <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto pb-24 md:pb-6 lg:pb-8">
            {location.pathname !== '/' && !(isUser && location.pathname === '/sales') && location.pathname !== '/scheduling' && !location.pathname.startsWith('/quote/') && (
              <button
                onClick={() => {
                  if (location.pathname.startsWith('/quote/')) {
                    navigate('/quotes');
                  } else if (window.history.length > 1) {
                    navigate(-1);
                  } else {
                    navigate('/');
                  }
                }}
                className="print-hide flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
            )}
            <AnimatedOutlet />
          </div>
        </main>

        <div className="print-hide"><CommentSidebar /></div>
        <AIAssistantWidget />
        <MobileTabBar />
      </div>
    </CommentSidebarProvider>
  );
}