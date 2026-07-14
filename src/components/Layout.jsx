import React, { useState, useEffect, useRef } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { LayoutDashboard, ShieldCheck, Users, UserCheck, Menu, X, LogOut, Settings, BarChart2, FileText, UserCircle, HardHat, AlertTriangle, DollarSign, CalendarClock, PackageSearch, FileSignature, BellRing, ChevronDown, Package, Mail, Images, BookOpen, UserCog, ArrowLeft, Headphones, UsersRound, Webhook } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import NotificationBell from '@/components/NotificationBell';
import GlobalSearch from '@/components/GlobalSearch';
import { CommentSidebarProvider } from '@/lib/CommentSidebarContext';
import CommentSidebar from '@/components/CommentSidebar';

// Nav groups definition — each group can be a direct link or a dropdown
const NAV_GROUPS = [
  {
    type: 'link',
    path: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
  },
  {
    type: 'link',
    path: '/sales',
    label: 'Sales',
    icon: UserCheck,
  },
  {
    type: 'dropdown',
    label: 'Operations',
    icon: PackageSearch,
    schedulingOrPOOrAdmin: true,
    hideFromSalesRep: true,
    items: [
      { path: '/operations', label: 'Operations Dashboard', icon: PackageSearch },
      { path: '/scheduling', label: 'Scheduling Hub', icon: CalendarClock },
      { path: '/purchasing', label: 'Purchasing Hub', icon: PackageSearch },
    ],
  },
  {
    type: 'link',
    path: '/approvals',
    label: 'Approvals',
    icon: ShieldCheck,
    adminOrEstimator: true,
  },
  {
    type: 'link',
    path: '/finance',
    label: 'Finance Hub',
    icon: DollarSign,
    adminOrFinance: true,
  },
  {
    type: 'link',
    path: '/payroll',
    label: 'Payroll',
    icon: DollarSign,
    adminOnly: true,
  },
  {
    type: 'dropdown',
    label: 'Admin',
    icon: Settings,
    adminOnly: true,
    items: [
      { path: '/users', label: 'Users', icon: Users },
      { path: '/support-tickets', label: 'Support Tickets', icon: Headphones },
      { path: '/email-logs', label: 'Email Logs', icon: Mail },
      { path: '/settings', label: 'Settings', icon: Settings },
      { path: '/tax-rates', label: 'Tax Rates', icon: DollarSign },
      { path: '/system-docs', label: 'SOPs', icon: BookOpen },
      { path: '/hd-intake', label: 'HD Lead Intake', icon: Webhook },
    ],
  },
  {
    type: 'link',
    path: '/hr',
    label: 'HR Portal',
    icon: UserCog,
    adminOrDataAdmin: true,
  },
  {
    type: 'link',
    path: '/contractor-dashboard',
    label: 'My Work',
    icon: HardHat,
    contractorOnly: true,
  },
  {
    type: 'link',
    path: '/email-logs',
    label: 'Email Logs',
    icon: Mail,
    hideFromAdmin: true,
    hideFromContractor: true,
  },
  {
    type: 'link',
    path: '/support',
    label: 'Support',
    icon: Headphones,
  },
  {
    type: 'link',
    path: '/profile',
    label: 'My Profile',
    icon: UserCircle,
  },
];

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSalesManager, setIsSalesManager] = useState(false);
  const [isScheduling, setIsScheduling] = useState(false);
  const [isPOOrderer, setIsPOOrderer] = useState(false);
  const [isContractor, setIsContractor] = useState(false);
  const [isSubcontractor, setIsSubcontractor] = useState(false);
  const [isFinance, setIsFinance] = useState(false);
  const [isDataAdmin, setIsDataAdmin] = useState(false);

  const [userEmail, setUserEmail] = useState('');
  const dropdownRefs = useRef({});
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    base44.auth.me().then(u => {
      setIsAdmin(u?.role === 'admin');
      setIsSalesManager(u?.role === 'sales_manager');
      setIsScheduling(u?.role === 'scheduling');
      setIsPOOrderer(u?.role === 'po_orderer');
      setIsContractor(u?.role === 'contractor');
      setIsSubcontractor(u?.role === 'subcontractor');
      setIsFinance(u?.role === 'finance');
      setIsDataAdmin(u?.role === 'data_admin');

      setUserEmail(u?.email || '');
      // Record first sign-in if not yet set
      if (u && !u.first_sign_in_date) {
        base44.functions.invoke('recordFirstSignIn', {}).catch(() => {});
      }
      // Redirect consultant (user role) to Sales hub if landing on dashboard
      if (u?.role === 'user' && window.location.pathname === '/') {
        navigate('/sales');
      }
      // Redirect scheduling role to Scheduling Hub if landing on dashboard
      if (u?.role === 'scheduling' && window.location.pathname === '/') {
        navigate('/scheduling');
      }
      // Redirect po_orderer role to Purchasing Hub if landing on dashboard
      if (u?.role === 'po_orderer' && window.location.pathname === '/') {
        navigate('/purchasing');
      }
      // Redirect finance role to Finance Hub if landing on dashboard
      if (u?.role === 'finance' && window.location.pathname === '/') {
        navigate('/finance');
      }
      // Redirect subcontractor role to Contractor Dashboard if landing on dashboard
      if (u?.role === 'subcontractor' && window.location.pathname === '/') {
        navigate('/contractor-dashboard');
      }
      // Redirect data_admin role to Sales dashboard if landing on dashboard
      if (u?.role === 'data_admin' && window.location.pathname === '/') {
        navigate('/sales');
      }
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

  const isUser = !isAdmin && !isScheduling && !isPOOrderer && !isContractor && !isSubcontractor && !isFinance && !isDataAdmin;

  const filterItem = (item) => {
    if (!item) return false;
    if (item.adminOnly && !isAdmin) return false;
    if (item.hideFromAdmin && isAdmin) return false;
    if (item.hideFromContractor && (isContractor || isSubcontractor)) return false;
    if (item.adminOrDataAdmin && !isAdmin && !isDataAdmin) return false;
    if (item.contractorOnly && !isContractor && !isSubcontractor) return false;
    if (item.schedulingOrAdmin && !isScheduling && !isAdmin) return false;
    if (item.schedulingOrPOOrAdmin && !isScheduling && !isPOOrderer && !isAdmin && !isFinance && !isDataAdmin) return false;
    if (item.adminOrSalesManager && !isAdmin && !isSalesManager) return false;
    if (item.hideFromSalesRep && isUser) return false;
    if (item.hideFromNonSalesAndAdmin && !isUser && !isAdmin && !isSalesManager) return false;
    if (item.adminOrEstimator && isUser && !isSalesManager) return false;
    if (isPOOrderer && item.path && !['/', '/purchasing', '/material-orders', '/materials-status', '/subcontractors', '/vendors', '/profile', '/support'].includes(item.path)) return false;
    if (isScheduling && item.path && !['/', '/operations', '/scheduling', '/approvals', '/contractor-report', '/sales-reps', '/material-orders', '/customers', '/materials-status', '/profile', '/support', '/email-logs'].includes(item.path)) return false;
    if ((isContractor || isSubcontractor) && item.path && !['/contractor-dashboard', '/profile', '/support'].includes(item.path)) return false;
    if (isFinance && item.path && !['/', '/finance', '/contractor-report', '/subcontractors', '/vendors', '/operations', '/profile', '/reporting', '/support', '/payment-summary', '/payment-alerts', '/payment-holds', '/signed-contracts', '/overdue-payments', '/subcontractor-payments', '/invoice-reconciliation', '/receipts', '/po-tracking', '/email-logs', '/system-docs'].includes(item.path)) return false;
    if (isDataAdmin && item.path && !['/subcontractors', '/vendors', '/leads', '/customers', '/hr', '/profile', '/operations', '/sales', '/support', '/rough-materials-advisor', '/quote-engagement', '/scheduling', '/'].includes(item.path)) return false;
    if (isSalesManager && item.path && !['/sales', '/leads', '/customers', '/quotes', '/quote-engagement', '/sales-reps', '/sales-manager', '/profile', '/support', '/email-logs', '/'].includes(item.path)) return false;
    return true;
  };

  // Build visible nav groups, filtering items inside dropdowns
  const visibleGroups = NAV_GROUPS
    .filter(group => {
      if (group.adminOnly && !isAdmin) return false;
      if (group.adminOrDataAdmin && !isAdmin && !isDataAdmin) return false;
      if (group.adminOrFinance && !isAdmin && !isFinance) return false;
      if (group.adminOrSalesManager && !isAdmin && !isSalesManager) return false;
      if (group.hideFromSalesRep && isUser) return false;
      if (group.type === 'dropdown') {
        const visibleItems = group.items.filter(filterItem);
        return visibleItems.length > 0;
      }
      return filterItem(group);
    })
    .map(group => {
      if (group.type === 'dropdown') {
        return { ...group, items: group.items.filter(filterItem) };
      }
      return group;
    });

  // Flat list of all leaf paths for mobile
  const allMobileItems = visibleGroups.flatMap(g =>
    g.type === 'link' ? [g] : g.items
  );

  return (
    <CommentSidebarProvider>
      <div className="min-h-screen bg-background flex flex-col">

        {/* Top Navigation Bar */}
        <header className="fixed top-0 left-0 right-0 z-40 bg-secondary text-secondary-foreground shadow-md h-14 flex items-center px-4 gap-2">
          {/* Logo */}
          <Link to="/" className="flex-shrink-0 mr-4">
            <h1 className="text-lg font-bold tracking-tight whitespace-nowrap">
              <span className="text-primary">Tri Coast</span> OS
            </h1>
          </Link>

          {/* Desktop Nav Items */}
          <nav className="hidden lg:flex items-center gap-1">
            {visibleGroups.map((group, idx) => {
              if (group.type === 'link') {
                const active = location.pathname === group.path;
                return (
                  <Link
                    key={group.path}
                    to={group.path}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all whitespace-nowrap ${
                      active
                        ? 'bg-primary text-primary-foreground shadow shadow-primary/25'
                        : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                    }`}
                  >
                    <group.icon className="w-4 h-4 shrink-0" />
                    {group.label}
                  </Link>
                );
              }

              // Dropdown group
              const isActive = group.items.some(i => i.path === location.pathname);
              const isOpen = openDropdown === idx;
              return (
                <div
                  key={group.label}
                  ref={el => dropdownRefs.current[idx] = el}
                  className="relative"
                >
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
                    <div
                      style={{ position: 'fixed', top: dropdownPos.top, left: dropdownPos.left, zIndex: 99999 }}
                      className="w-52 bg-white border border-gray-200 rounded-lg shadow-2xl py-1"
                    >
                      {group.items.map(item => {
                        const active = location.pathname === item.path;
                        return (
                          <Link
                            key={item.path}
                            to={item.path}
                            onClick={() => setOpenDropdown(null)}
                            className={`flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition-all ${
                              active
                                ? 'bg-primary text-white'
                                : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                            }`}
                          >
                            <item.icon className="w-4 h-4 shrink-0" />
                            {item.label}
                          </Link>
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
            <div className="hidden md:block w-64">
              <GlobalSearch />
            </div>
            <NotificationBell userEmail={userEmail} />
            <button
              onClick={() => base44.auth.logout()}
              className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
            {/* Mobile hamburger */}
            <button className="lg:hidden p-1.5 rounded-md hover:bg-sidebar-accent" onClick={() => setMobileOpen(v => !v)}>
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {/* Mobile dropdown menu */}
        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-30 bg-black/50 pt-14" onClick={() => setMobileOpen(false)}>
            <div className="bg-secondary w-full shadow-xl py-2 max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
              {visibleGroups.map((group, gIdx) => (
                group.type === 'link' ? (
                  <Link
                    key={group.path}
                    to={group.path}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-5 py-3 text-sm font-medium transition-all ${
                      location.pathname === group.path
                        ? 'bg-primary text-primary-foreground'
                        : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                    }`}
                  >
                    <group.icon className="w-4 h-4" />
                    {group.label}
                  </Link>
                ) : (
                  <div key={group.label}>
                    <div className="px-5 py-2 text-xs font-semibold text-sidebar-foreground/40 uppercase tracking-wider mt-1">
                      {group.label}
                    </div>
                    {group.items.map(item => (
                      <Link
                        key={item.path}
                        to={item.path}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-3 px-7 py-2.5 text-sm font-medium transition-all ${
                          location.pathname === item.path
                            ? 'bg-primary text-primary-foreground'
                            : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                        }`}
                      >
                        <item.icon className="w-4 h-4" />
                        {item.label}
                      </Link>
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
        <main className="flex-1 pt-14">
          <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
            {location.pathname !== '/' && !(isUser && location.pathname === '/sales') && location.pathname !== '/scheduling' && (
              <button
                onClick={() => navigate(-1)}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
            )}
            <Outlet />
          </div>
        </main>

        <CommentSidebar />
      </div>
    </CommentSidebarProvider>
  );
}