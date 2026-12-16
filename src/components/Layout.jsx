import React, { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useNavigationGuard } from '@/lib/NavigationGuardContext';
import {   LayoutDashboard, TrendingUp, ShieldCheck, Users, UserCheck, Menu, X, LogOut, Settings, BarChart2, FileText, UserCircle, AlertTriangle, DollarSign, CalendarClock, CalendarDays, PackageSearch, FileSignature, BellRing, ChevronDown, Package, Mail, Images, BookOpen, UserCog, ArrowLeft, Headphones, UsersRound, UserX, Sun, Moon,   Workflow, MessageSquare, ClipboardList, Database, FlaskConical, HardHat, FolderOpen } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import NotificationBell from '@/components/NotificationBell';
import WhatsNewPopover from '@/components/WhatsNewPopover';
import RoleSwitcher from '@/components/RoleSwitcher';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import DataSourceSwitch from '@/components/DataSourceSwitch';
import SearchPopover from '@/components/SearchPopover';
import { CommentSidebarProvider } from '@/lib/CommentSidebarContext';
import CommentSidebar from '@/components/CommentSidebar';
import AIAssistantWidget from '@/components/AIAssistantWidget';
import GlobalUndoSendBar from '@/components/email/GlobalUndoSendBar';
import ReadOnlySystemBanner from '@/components/ReadOnlySystemBanner';
import RequiredUpdateBanner from '@/components/RequiredUpdateBanner';
import MeetingReminderBanner from '@/components/MeetingReminderBanner';
import ChatArrivalPopup from '@/components/chat/ChatArrivalPopup';
import AnimatedOutlet from '@/components/AnimatedOutlet';
import PageErrorBoundary from '@/components/PageErrorBoundary';
import MobileTabBar from '@/components/MobileTabBar';
import { useReadOnlyMode } from '@/lib/useReadOnlyMode';
import { useTheme } from '@/lib/useTheme';
import { useLanguage } from '@/lib/LanguageContext';
import useAppSessionReporter from '@/hooks/useAppSessionReporter';

// Module-level NavLink — stable component type so React doesn't remount
// every nav link on each Layout render. The guarded-navigate callback is
// supplied per-render via a ref, so the component stays stable but always
// calls the latest guard check.
const _navGuardRef = { current: null };
function NavLink({ path, className, onClick, children }) {
  const location = useLocation();
  const active = location.pathname === path;
  return (
    <button
      aria-current={active ? 'page' : undefined}
      className={className}
      onClick={() => {
        onClick?.();
        _navGuardRef.current?.(path);
      }}
    >
      {children}
    </button>
  );
}

// Nav groups definition — each group can be a direct link or a dropdown
// `label` stays as the English fallback; `labelKey` is the reviewed translation
// key the nav is rendered from, so switching language re-renders in place.
// Messages stays in a consultant's menu: it carries the unread mentions / comments badge.
const CONSULTANT_MENU = new Set(['/', '/leads', '/quotes', '/messages', '/master-calendar', '/my-money']);
// New UI: a sales manager's menu: Today (Team today), Leads, Quotes, Calendar, then the report
// pages. The old Dashboard stays at /dashboard and the Sales page under More. Approvals is not in
// a manager's top bar (owner, 2026-12-14: it is in Quotes): the Quotes page has the To approve tab
// and an Approvals button for the rest (custom lines, reopen requests, PO approvals).
const MANAGER_MENU = ['/', '/leads', '/quotes', '/master-calendar', '/messages', '/sales'];

const NAV_GROUPS = [
  { type: 'link', path: '/', label: 'Dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard },
  // New UI: a consultant's own menu is Today, Leads, Quotes, Calendar, My money (see filterItem).
  { type: 'link', path: '/leads', label: 'Leads', icon: Users, consultantOnly: true },
  { type: 'link', path: '/quotes', label: 'Quotes', icon: FileText, consultantOnly: true },
  { type: 'link', path: '/messages', label: 'Messages', labelKey: 'nav.messages', icon: MessageSquare },
  { type: 'link', path: '/master-calendar', label: 'Calendar', labelKey: 'nav.calendar', icon: CalendarDays, masterCalendar: true },
  { type: 'link', path: '/my-money', label: 'Commission', icon: DollarSign, consultantOnly: true },
  { type: 'link', path: '/sales', label: 'Sales', labelKey: 'nav.sales', icon: UserCheck },
  { type: 'link', path: '/reporting', label: 'Reporting', labelKey: 'nav.reporting', icon: BarChart2, reportingAccess: true },
  // New UI: the Metrics page, for the roles whose dashboard shows the insights
  { type: 'link', path: '/metrics', label: 'Metrics', icon: TrendingUp, metricsAccess: true },
  {
    type: 'dropdown', label: 'Operations', labelKey: 'nav.operations', icon: PackageSearch,
    schedulingOrPOOrAdmin: true, hideFromSalesRep: true,
    items: [
      { path: '/operations', label: 'Ops Dashboard', labelKey: 'nav.opsDashboard', icon: PackageSearch },
      { path: '/operations-manager', label: 'Ops Manager', labelKey: 'nav.opsManager', icon: ClipboardList, operationsManager: true },
      { path: '/lead-automation', label: 'Lead Automation', labelKey: 'nav.leadAutomation', icon: Workflow, adminOrDataAdmin: true },
      { path: '/scheduling', label: 'Scheduling Hub', labelKey: 'nav.schedulingHub', icon: CalendarClock },
      { path: '/purchasing', label: 'Purchasing Hub', labelKey: 'nav.purchasingHub', icon: PackageSearch },
      { path: '/project-manager', label: 'Project Manager', labelKey: 'nav.projectManager', icon: UserCog },
      { path: '/my-jobs', label: 'Subcontractors', labelKey: 'nav.subcontractors', icon: HardHat },
    ],
  },
  { type: 'link', path: '/approvals', label: 'Approvals', labelKey: 'nav.approvals', icon: ShieldCheck, adminOrEstimator: true },
  { type: 'link', path: '/finance', label: 'Finance Hub', labelKey: 'nav.financeHub', icon: DollarSign, adminOrFinance: true },
  { type: 'link', path: '/hr', label: 'HR Portal', labelKey: 'nav.hrPortal', icon: UserCog, adminOrDataAdminOrFinance: true },
  { type: 'link', path: '/invoicing', label: 'Invoicing', labelKey: 'nav.invoicing', icon: FileText, contractorOnly: true },
  { type: 'link', path: '/email-logs', label: 'Email Logs', labelKey: 'nav.emailLogs', icon: Mail, hideFromAdmin: true, hideFromContractor: true },
  { type: 'link', path: '/support', label: 'Support', labelKey: 'nav.support', icon: Headphones, hideFromAdmin: true },
  { type: 'link', path: '/profile', label: 'My Profile', labelKey: 'nav.profile', icon: UserCircle },
  { type: 'link', path: '/resources', label: 'Resources', labelKey: 'nav.resources', icon: FolderOpen, resourcesAccess: true },
  {
    type: 'dropdown', label: 'Admin', labelKey: 'nav.admin', icon: Settings, adminOnly: true,
    items: [
      { path: '/users', label: 'Users', labelKey: 'nav.users', icon: Users },
      { path: '/role-accountability', label: 'Role Accountability', labelKey: 'nav.roleAccountability', icon: BarChart2, adminOrSalesManager: true },
      { path: '/reassignment-tool', label: 'Reassignment Tool', labelKey: 'nav.reassignmentTool', icon: UserX },
      { path: '/database-backup', label: 'Database Backup', labelKey: 'nav.databaseBackup', icon: Database },
      { path: '/support-tickets', label: 'Support Tickets', labelKey: 'nav.supportTickets', icon: Headphones },
      { path: '/qa', label: 'QA', labelKey: 'nav.qa', icon: FlaskConical },
      { path: '/email-logs', label: 'Email Logs', labelKey: 'nav.emailLogs', icon: Mail },
      { path: '/settings', label: 'Settings', labelKey: 'common.settings', icon: Settings },
      { path: '/settings?tab=catalog', label: 'Service Catalog', labelKey: 'nav.serviceCatalog', icon: Package },
      { path: '/settings?tab=notifications', label: 'Notifications', labelKey: 'nav.notifications', icon: BellRing },
      { path: '/system-docs', label: 'SOPs', labelKey: 'nav.sops', icon: BookOpen },
      { path: '/support', label: 'Support', labelKey: 'nav.support', icon: Headphones },
    ],
  },
];

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { checkGuard } = useNavigationGuard();
  const readOnlyState = useReadOnlyMode();
  const { theme, toggle: toggleTheme } = useTheme();
  const { t } = useLanguage();
  const { user } = useAuth();
  useAppSessionReporter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(null);
  const dropdownRefs = useRef({});
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0 });
  const headerRef = useRef(null);
  const [headerHeight, setHeaderHeight] = useState(56);

  // Derive all role flags from the authenticated user in one pass — replaces
  // 12 separate useState calls + a redundant base44.auth.me() network request
  // (AuthContext already fetched the user and called recordFirstSignIn).
  const role = user?.role;
  const { isAdmin, isSalesManager, isScheduling, isPOOrderer, isContractor,
    isSubcontractor, isFinance, isProjectManager, isDataAdmin, isContractAdmin,
    isOperationsManager, userEmail } = useMemo(() => ({
      isAdmin: role === 'admin',
      isSalesManager: role === 'sales_manager',
      isScheduling: role === 'scheduling',
      isPOOrderer: role === 'po_orderer',
      isContractor: role === 'contractor',
      isSubcontractor: role === 'subcontractor',
      isFinance: role === 'finance',
      isProjectManager: role === 'project_manager',
      isDataAdmin: role === 'data_admin',
      isContractAdmin: role === 'contract_admin',
      isOperationsManager: role === 'operations_manager',
      userEmail: user?.email || '',
  }), [role, user?.email]);

  // Role-based landing-page redirect — runs once when the user becomes available.
  useEffect(() => {
    if (!user) return;
    const r = user.role;
    const path = window.location.pathname;
    if (path !== '/') return;
    if (r === 'data_admin') navigate('/');
    else if (r === 'operations_manager') navigate('/operations-manager');
    else if (r === 'po_orderer') navigate('/purchasing');
    else if (r === 'scheduling') navigate('/scheduling');
    else if (r === 'project_manager') navigate('/project-manager');
  }, [user, navigate]);

  // Unread mentions + comments count — drives the Messages nav link badge.
  // Uses count() (a single number, no records transferred) instead of
  // fetching 50 full notification records every minute.
  const { data: messagesUnreadCount = 0 } = useQuery({
    queryKey: ['messages-unread-count', userEmail],
    queryFn: () => base44.entities.Notification.count(
      { user_email: userEmail, read: false, type: { $in: ['mention', 'comment', 'customer_reply'] } } // the three tabs of the Messages page
    ),
    enabled: !!userEmail,
    staleTime: 30000,
    refetchInterval: 60000,
  });

  // Guarded navigation — checks if any page has registered an unsaved-changes guard
  const guardedNavigate = (path) => {
    if (checkGuard(path)) {
      navigate(path);
    }
    // if guard returns false, it handled showing the dialog itself
  };
  // Keep the module-level ref pointing at the latest guardedNavigate so
  // the stable NavLink component always calls the current guard.
  _navGuardRef.current = guardedNavigate;

  useEffect(() => {
    const handler = (e) => {
      const clickedInsideAny = Object.values(dropdownRefs.current).some(ref => ref && ref.contains(e.target));
      if (!clickedInsideAny) setOpenDropdown(null);
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  // Measure the header height so the fixed header (which can grow when nav links wrap)
  // never overlaps page content. ResizeObserver keeps it in sync across breakpoints.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const update = () => setHeaderHeight(el.offsetHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isUser = !isAdmin && !isScheduling && !isPOOrderer && !isContractor && !isSubcontractor && !isFinance && !isProjectManager && !isDataAdmin && !isContractAdmin && !isOperationsManager;
  const isConsultant = isUser && !isSalesManager;

  // New UI: the top menu stays on one line. navFit = how many entries fit the width; the rest go under "More".
  const navRef = useRef(null);
  const navMeasureRef = useRef(null);
  const [navFit, setNavFit] = useState(99);

  const filterItem = (item) => {
    if (!item) return false;
    // New UI: consultants get five entries only; everything else they reach from these.
    if (isConsultant) return CONSULTANT_MENU.has(item.path);
    if (isSalesManager && (item.path === '/leads' || item.path === '/quotes')) return true;
    if (item.consultantOnly) return false;
    // QA is internal-tooling: available to every staff role, never to the
    // external contractor/subcontractor logins.
    if (item.qaAccess) return !isContractor && !isSubcontractor;
    // New UI: Reporting and Metrics are tabs of the Sales area (owner, 2026-12-14), so whoever has
    // Sales in their menu reaches them there; roles without Sales keep their own links.
    if ((item.path === '/reporting' || item.path === '/metrics') && (isAdmin || isSalesManager || isFinance || isDataAdmin)) return false;
    // New UI: Metrics shows what the dashboard insights show, so it follows the same roles.
    if (item.metricsAccess) return isAdmin || isSalesManager || isFinance || isContractAdmin || isDataAdmin || isScheduling || isConsultant;
    // Company Resources (the shared document library) was reachable from every
    // profile before it became its own page, so every role keeps it.
    if (item.resourcesAccess) return true;
    // Central Reporting is built on admin/finance access — other roles would
    // open it to empty reports, so it stays with those two.
    // Reporting is open to admins and finance, plus a sales manager who has
    // managed regions assigned (their reports are limited to those regions).
    if (item.reportingAccess) {
      return isAdmin || isFinance || (isSalesManager && (user?.managed_regions || []).length > 0);
    }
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
    if (item.operationsManager && !isOperationsManager && !isAdmin) return false;
    if (item.contractorOnly && !isContractor && !isSubcontractor) return false;
    if (item.subcontractorOnly && !isSubcontractor && !isAdmin) return false;
    if (item.schedulingOrAdmin && !isScheduling && !isAdmin) return false;
    if (item.schedulingOrPOOrAdmin && !isScheduling && !isPOOrderer && !isAdmin && !isFinance && !isDataAdmin && !isContractAdmin) return false;
    if (item.adminOrSalesManager && !isAdmin && !isSalesManager) return false;
    if (item.adminOrSalesManagerOrDataAdmin && !isAdmin && !isSalesManager && !isDataAdmin) return false;
    if (item.hideFromSalesRep && isUser) return false;
    if (item.hideFromNonSalesAndAdmin && !isUser && !isAdmin && !isSalesManager) return false;
    if (item.adminOrEstimator && isUser && !isSalesManager && !isScheduling) return false;
    if (isPOOrderer && item.path && !['/messages', '/purchasing', '/material-orders', '/materials-status', '/subcontractors', '/vendors', '/rough-materials-advisor', '/profile', '/support'].includes(item.path)) return false;
    if (isScheduling && item.path && !['/messages', '/operations', '/scheduling', '/contractor-report', '/sales-reps', '/material-orders', '/customers', '/materials-status', '/profile', '/support', '/email-logs', '/quotes'].includes(item.path)) return false;
    if (isContractor && item.path && !['/', '/contractor-dashboard', '/invoicing', '/messages', '/profile', '/support'].includes(item.path)) return false;
    if (isSubcontractor && item.path && !['/', '/my-jobs', '/contractor-dashboard', '/invoicing', '/messages', '/profile', '/support'].includes(item.path)) return false;
    if (isFinance && item.path && !['/', '/messages', '/finance', '/sales', '/contractor-report', '/subcontractors', '/vendors', '/operations', '/profile', '/reporting', '/support', '/payment-summary', '/payment-alerts', '/payment-holds', '/signed-contracts', '/overdue-payments', '/subcontractor-payments', '/invoice-reconciliation', '/receipts', '/po-tracking', '/email-logs', '/system-docs', '/hr'].includes(item.path)) return false;
    if (isContractAdmin && item.path && !['/', '/messages', '/master-calendar', '/finance', '/contractor-report', '/subcontractors', '/vendors', '/operations', '/profile', '/support', '/payment-summary', '/payment-alerts', '/payment-holds', '/signed-contracts', '/overdue-payments', '/subcontractor-payments', '/invoice-reconciliation', '/receipts', '/po-tracking', '/email-logs', '/system-docs', '/hr'].includes(item.path)) return false;
    if (isDataAdmin && item.path && !['/subcontractors', '/vendors', '/leads', '/customers', '/hr', '/profile', '/operations', '/support', '/rough-materials-advisor', '/quote-engagement', '/scheduling', '/lead-automation', '/email-logs', '/sales', '/messages', '/'].includes(item.path)) return false;
    if (isSalesManager && item.path === '/approvals') return false;
    if (isSalesManager && item.path && !['/sales', '/leads', '/customers', '/quotes', '/quote-engagement', '/sales-reps', '/sales-manager', '/approvals', '/profile', '/support', '/email-logs', '/messages', '/master-calendar', '/'].includes(item.path)) return false;
    if (isProjectManager && item.path && !['/messages', '/master-calendar', '/project-manager', '/profile', '/support'].includes(item.path)) return false;
    if (isOperationsManager && item.path && !['/', '/messages', '/master-calendar', '/operations-manager', '/operations', '/scheduling', '/purchasing', '/project-manager', '/subcontractors', '/vendors', '/escalations', '/warranties', '/material-orders', '/materials-status', '/quote-engagement', '/contractor-report', '/system-docs', '/profile', '/support'].includes(item.path)) return false;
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
    .map(group => {
      if (group.type === 'dropdown' && group.labelKey === 'nav.operations') {
        if (isScheduling) {
          return { type: 'link', path: '/scheduling', label: 'Scheduling Hub', labelKey: 'nav.schedulingHub', icon: CalendarClock };
        }
        if (isProjectManager) {
          return { type: 'link', path: '/project-manager', label: 'Project Manager Hub', labelKey: 'nav.projectManagerHub', icon: UserCog };
        }
        // A subcontractor only reaches their own jobs here, so it stays a
        // plain link instead of a one-item dropdown.
        if (isSubcontractor && !isAdmin) {
          return { type: 'link', path: '/my-jobs', label: 'Subcontractors', labelKey: 'nav.subcontractors', icon: HardHat };
        }
      }
      return group.type === 'dropdown' ? { ...group, items: group.items.filter(filterItem) } : group;
    });

  // Labels are translated here, at render time, so a language switch re-renders
  // the navigation in place — no reload, nothing beneath it loses its state.
  // New UI: a consultant's Messages entry sits at the end of the menu.
  // Consultants and sales managers: Messages last (shown as a fixed icon on wide screens).
  // A manager's entries follow MANAGER_MENU; anything else they can open comes after.
  const managerRank = (g) => { const i = MANAGER_MENU.indexOf(g.path); return i === -1 ? MANAGER_MENU.length : i; };
  const orderedGroups = isConsultant || isSalesManager
    ? [
      ...(isSalesManager
        ? visibleGroups.filter((g) => g.path !== '/messages').map((g, i) => [g, i]).sort((a, b) => managerRank(a[0]) - managerRank(b[0]) || a[1] - b[1]).map(([g]) => g)
        : visibleGroups.filter((g) => g.path !== '/messages')),
      ...visibleGroups.filter((g) => g.path === '/messages'),
    ]
    : visibleGroups;
  const navGroups = useMemo(() => orderedGroups.map(group => ({
    ...group,
    label: (isConsultant || isSalesManager) && group.path === '/' ? 'Today' : t(group.labelKey || group.label),
    items: group.items
      ? group.items.map(item => ({ ...item, label: t(item.labelKey || item.label) }))
      : group.items,
  })), [orderedGroups, t, isConsultant, isSalesManager]);

  // New UI: count how many menu entries fit on one line (from the unseen copy), again on every resize.
  // New UI: on a wide screen a consultant's Messages is its own button after the menu, so it never
  // moves under "More" and its unread badge is always in sight. The phone menu keeps it, last.
  const desktopGroups = isConsultant || isSalesManager ? navGroups.filter((g) => g.path !== '/messages') : navGroups;
  const navKey = desktopGroups.map(g => g.label).join('|');
  useLayoutEffect(() => {
    const nav = navRef.current, measure = navMeasureRef.current;
    if (!nav || !measure) return undefined;
    const calc = () => {
      const widths = [...measure.children].map(c => c.getBoundingClientRect().width);
      const more = widths.pop() || 90;
      const gap = 4, room = nav.clientWidth;
      if (!room) return;
      if (widths.reduce((a, w) => a + w + gap, 0) <= room) { setNavFit(widths.length); return; }
      let used = more, n = 0;
      for (const w of widths) { if (used + w + gap > room) break; used += w + gap; n += 1; }
      setNavFit(n);
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [navKey]);

  // NavLink is defined at module scope (below) so it's a stable component
  // type — defining it inside Layout's body recreated the type on every
  // render, forcing React to unmount/remount all nav links each time.

  const isReadOnlyActive = !!readOnlyState.active;

  // When a page is opened embedded (e.g. a PO in the Purchasing job-tree iframe modal),
  // render only the page content — no top nav header, back button, or app chrome.
  const embedded = new URLSearchParams(location.search).get('embedded') === '1';

  if (embedded) {
    return (
      <CommentSidebarProvider>
        <div className="min-h-screen bg-background">
          <main className="flex-1">
            <div className="w-full min-w-0 p-4 sm:p-6 lg:p-8 pb-6">
              <PageErrorBoundary key={location.pathname}>
                <AnimatedOutlet />
              </PageErrorBoundary>
            </div>
          </main>
        </div>
      </CommentSidebarProvider>
    );
  }

  return (
    <CommentSidebarProvider>
      <div className="min-h-screen w-full max-w-full overflow-x-clip bg-background flex flex-col">

        {/* Top Navigation Bar */}
        <header ref={headerRef} className="print-hide fixed top-0 left-0 right-0 z-40 bg-secondary text-secondary-foreground shadow-md min-h-14 flex items-center gap-2" style={{ paddingTop: 'env(safe-area-inset-top)', paddingLeft: 'calc(env(safe-area-inset-left) + 1rem)', paddingRight: 'calc(env(safe-area-inset-right) + 1rem)', boxSizing: 'content-box' }}>
          {/* Logo */}
          <NavLink path="/" className="flex-shrink-0 mr-2 xl:mr-4 text-left">
            <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight whitespace-nowrap">
              <span className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-primary/10 ring-1 ring-primary/20 shadow-sm">
                <img src="https://static.wixstatic.com/media/46ea91_10e569c1e9634be4a5d6ed39ca7d6266~mv2.png" alt="Tri Coast" className="h-6 w-auto brightness-0 invert" />
                <span className="text-primary tracking-wider">OS</span>
              </span>
            </h1>
          </NavLink>

          {/* New UI: Back lives in the top bar as an arrow, so it no longer takes a line of every page */}
          {location.pathname !== '/' && !(isUser && location.pathname === '/sales') && location.pathname !== '/scheduling' && !location.pathname.startsWith('/quote/') && (
            <button
              onClick={() => { if (window.history.length > 1) navigate(-1); else navigate('/'); }}
              title={t('common.back')}
              aria-label={t('common.back')}
              className="print-hide flex-shrink-0 -ml-1 mr-1 flex h-8 w-8 items-center justify-center rounded-md text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}

          {/* New UI: an unseen copy of every menu entry, only there to be measured */}
          <div ref={navMeasureRef} aria-hidden="true" className="pointer-events-none invisible absolute left-0 top-0 hidden h-0 items-center overflow-hidden lg:flex">
            {desktopGroups.map((group) => (
              <span key={group.path || group.label} className="flex items-center gap-2 px-2.5 xl:px-3 py-1.5 text-sm font-medium whitespace-nowrap">
                <group.icon className="w-4 h-4 shrink-0" />
                {group.path !== '/messages' && group.label}
                {group.type !== 'link' && <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            ))}
            <span className="flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 text-sm font-medium whitespace-nowrap"><Menu className="w-4 h-4" />More<ChevronDown className="w-3.5 h-3.5" /></span>
          </div>

          {/* Desktop Nav Items. New UI: always one line. Entries that do not fit the width move under "More". */}
          <nav ref={navRef} className="hidden lg:flex flex-1 min-w-0 items-center flex-nowrap gap-x-0.5 xl:gap-x-1">
            {desktopGroups.slice(0, navFit).map((group, idx) => {
              if (group.type === 'link') {
                const active = location.pathname === group.path;
                return (
                  <NavLink
                    key={group.path}
                    path={group.path}
                    className={`flex items-center gap-2 px-2.5 xl:px-3 py-1.5 rounded-md text-sm font-medium transition-all whitespace-nowrap ${
                      active
                        ? 'bg-primary text-primary-foreground shadow shadow-primary/25'
                        : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                    }`}
                  >
                    <group.icon className="w-4 h-4 shrink-0" />
                    {group.path !== '/messages' && group.label}
                    {group.path === '/messages' && messagesUnreadCount > 0 && (
                      <span className="ml-1 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold leading-none" title={`${messagesUnreadCount} unread: mentions, comments and customer replies`} data-testid="messages-badge">
                        {messagesUnreadCount > 99 ? '99+' : messagesUnreadCount}
                      </span>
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
                    className={`flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-md text-sm font-medium transition-all whitespace-nowrap ${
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
            {desktopGroups.length > navFit && (() => {
              const hidden = desktopGroups.slice(navFit);
              const isOpen = openDropdown === 'more';
              const isActive = hidden.some(g => (g.type === 'link' ? g.path === location.pathname : g.items.some(i => i.path === location.pathname)));
              const row = (item, key) => {
                const active = location.pathname === item.path;
                return (
                  <NavLink key={key} path={item.path} onClick={() => setOpenDropdown(null)} className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition-all ${active ? 'bg-primary text-white' : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'}`}>
                    <item.icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </NavLink>
                );
              };
              return (
                <div ref={el => dropdownRefs.current.more = el} className="relative">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isOpen) {
                        const rect = dropdownRefs.current.more?.getBoundingClientRect();
                        setDropdownPos({ top: rect ? rect.bottom + 4 : 0, left: rect ? Math.max(8, Math.min(rect.left, window.innerWidth - 232)) : 0 });
                      }
                      setOpenDropdown(isOpen ? null : 'more');
                    }}
                    title="More pages"
                    className={`flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-md text-sm font-medium transition-all whitespace-nowrap ${isActive ? 'bg-primary text-primary-foreground shadow shadow-primary/25' : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'}`}
                  >
                    <Menu className="w-4 h-4 shrink-0" />
                    More
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && createPortal(
                    <div style={{ position: 'fixed', top: dropdownPos.top, left: dropdownPos.left, zIndex: 99999, maxHeight: 'calc(100vh - 80px)' }} className="w-56 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-2xl py-1">
                      {hidden.map(g => (g.type === 'link' ? row(g, g.path) : (
                        <div key={g.label} className="border-t border-gray-100 first:border-t-0">
                          <p className="px-4 pt-2.5 pb-1 text-[11px] font-bold uppercase tracking-wide text-gray-400">{g.label}</p>
                          {g.items.map(i => row(i, g.label + i.path))}
                        </div>
                      )))}
                    </div>,
                    document.body
                  )}
                </div>
              );
            })()}
          </nav>
          {(isConsultant || isSalesManager) && (
            <NavLink
              path="/messages"
              className={`hidden lg:flex shrink-0 items-center gap-1.5 px-2.5 py-1.5 rounded-md text-sm font-medium transition-all whitespace-nowrap ${
                location.pathname === '/messages'
                  ? 'bg-primary text-primary-foreground shadow shadow-primary/25'
                  : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
              }`}
            >
              <span className="inline-flex items-center gap-1.5" title={messagesUnreadCount > 0 ? `Messages: ${messagesUnreadCount} unread (mentions, comments, customer replies)` : 'Messages: mentions, comments and customer replies'} data-testid="consultant-messages">
                <MessageSquare className="w-4 h-4 shrink-0" aria-label={t('nav.messages')} />
                {messagesUnreadCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold leading-none" data-testid="messages-badge">
                    {messagesUnreadCount > 99 ? '99+' : messagesUnreadCount}
                  </span>
                )}
              </span>
            </NavLink>
          )}

          {/* Right side actions */}
          <div className="ml-auto flex items-center gap-3">
            <div className="hidden md:block">
              <SearchPopover />
            </div>
            <NotificationBell userEmail={userEmail} />
            <WhatsNewPopover />
            <button
              onClick={toggleTheme}
              aria-label={t('common.toggleDarkMode')}
              className="p-1.5 rounded-md text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-all"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <DataSourceSwitch />
            <RoleSwitcher />
            {isConsultant && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="p-1.5 rounded-md text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-all" title="Your account, documents and help" data-testid="account-menu">
                    <UserCircle className="w-5 h-5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => navigate('/profile')}><UserCircle className="mr-2 h-4 w-4" />My profile &amp; password</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate(`/sales-rep/${encodeURIComponent(user?.email || '')}`)} data-testid="account-sales-profile"><UserCheck className="mr-2 h-4 w-4" />My sales profile</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/dashboard')} data-testid="account-dashboard"><LayoutDashboard className="mr-2 h-4 w-4" />My dashboard &amp; job progress</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/signed-contracts')} data-testid="account-signed-contracts"><FileSignature className="mr-2 h-4 w-4" />Signed contracts</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/ai-calling')} data-testid="account-ai-calling"><Workflow className="mr-2 h-4 w-4" />AI calling</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/email-logs')} data-testid="account-email-logs"><Mail className="mr-2 h-4 w-4" />Email logs</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate('/resources')}><FolderOpen className="mr-2 h-4 w-4" />Documents &amp; SOPs</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/support')}><Headphones className="mr-2 h-4 w-4" />Help &amp; support</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => base44.auth.logout()}><LogOut className="mr-2 h-4 w-4" />{t('common.signOut')}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <button
              onClick={() => base44.auth.logout()}
              title={t('common.signOut')}
              className="hidden lg:flex items-center gap-2 px-2 2xl:px-3 py-1.5 rounded-md text-sm font-medium text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden 2xl:inline">{t('common.signOut')}</span>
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
              {navGroups.map((group) => (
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
                    {group.path === '/messages' && messagesUnreadCount > 0 && (
                      <span className="ml-auto inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold leading-none">
                        {messagesUnreadCount}
                      </span>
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
                {t('common.signOut')}
              </button>
            </div>
          </div>
        )}

        {/* Main content */}
        <main
          className="flex-1 min-w-0 w-full overflow-x-clip"
          style={{ paddingTop: `${headerHeight + (isReadOnlyActive ? 40 : 0)}px` }}
        >
          {/* Virtual meeting reminder — 24h before, 1h before, and at start */}
          <MeetingReminderBanner offsetTop={headerHeight + (isReadOnlyActive ? 40 : 0)} />
          {/* Required refresh — pinned under the top navigation when a newer build is live */}
          <RequiredUpdateBanner offsetTop={headerHeight + (isReadOnlyActive ? 40 : 0)} />
          <div className="w-full min-w-0 p-4 sm:p-6 lg:p-8 pb-24 md:pb-6 lg:pb-8">
            <PageErrorBoundary key={location.pathname}>
              <AnimatedOutlet />
            </PageErrorBoundary>
          </div>
        </main>

        <div className="print-hide"><CommentSidebar /></div>
        {isAdmin && <AIAssistantWidget />}
        <GlobalUndoSendBar />
        <ChatArrivalPopup />
        <MobileTabBar />
      </div>
    </CommentSidebarProvider>
  );
}