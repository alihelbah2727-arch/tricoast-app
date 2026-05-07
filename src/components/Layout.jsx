import React, { useState, useEffect, useRef } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { LayoutDashboard, ShieldCheck, Users, UserCheck, Menu, X, LogOut, Settings, BarChart2, FileText, UserCircle, HardHat, AlertTriangle, DollarSign, CalendarClock, PackageSearch, FileSignature, BellRing, Building2, ChevronDown, UserCircle2, Package } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import NotificationBell from '@/components/NotificationBell';
import { CommentSidebarProvider } from '@/lib/CommentSidebarContext';
import CommentSidebar from '@/components/CommentSidebar';
import { TourProvider } from '@/components/onboarding/TourController';

// Nav groups definition — each group can be a direct link or a dropdown
const NAV_GROUPS = [
  {
    type: 'link',
    path: '/',
    label: 'Dashboard',
    icon: LayoutDashboard,
  },
  {
    type: 'dropdown',
    label: 'Sales',
    icon: UserCheck,
    items: [
      { path: '/leads', label: 'Leads', icon: UserCheck },
      { path: '/lead-performance', label: 'Lead Performance', icon: BarChart2, adminOnly: true },
      { path: '/customers', label: 'Customers', icon: Users },
      { path: '/signed-contracts', label: 'Signed Contracts', icon: FileSignature },
    ],
  },
  {
    type: 'dropdown',
    label: 'Operations',
    icon: PackageSearch,
    items: [
      { path: '/scheduling', label: 'Scheduling', icon: CalendarClock, schedulingOrAdmin: true },
      { path: '/materials-status', label: 'Materials Status', icon: PackageSearch, hideFromSalesRep: true },
      { path: '/material-orders', label: 'Material Orders', icon: FileText, hideFromSalesRep: true },
      { path: '/approvals', label: 'Approvals', icon: ShieldCheck, adminOrEstimator: true },
    ],
  },
  {
    type: 'dropdown',
    label: 'Finance',
    icon: DollarSign,
    items: [
      { path: '/payment-alerts', label: 'Payment Alerts', icon: BellRing, schedulingOrPOOrAdmin: true },
      { path: '/payment-summary', label: 'Payment Summary', icon: DollarSign, adminOnly: true },
      { path: '/overdue-payments', label: 'Overdue Payments', icon: AlertTriangle, adminOnly: true },
      { path: '/reporting', label: 'Reporting', icon: BarChart2, adminOnly: true },
      { path: '/receipts', label: 'Receipt Breakdown', icon: FileText, adminOnly: true },
    ],
  },
  {
    type: 'dropdown',
    label: 'Admin',
    icon: Settings,
    adminOnly: true,
    items: [
      { path: '/users', label: 'Users', icon: Users },
      { path: '/sales-reps', label: 'Sales Reps', icon: UserCircle2 },
      { path: '/vendors', label: 'Vendors', icon: Building2 },
      { path: '/contractor-report', label: 'Contractor Report', icon: HardHat },
      { path: '/settings', label: 'Settings', icon: Settings },
    ],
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
    path: '/profile',
    label: 'My Profile',
    icon: UserCircle,
  },
];

export default function Layout() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isScheduling, setIsScheduling] = useState(false);
  const [isPOOrderer, setIsPOOrderer] = useState(false);
  const [isContractor, setIsContractor] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const dropdownRefs = useRef({});
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    base44.auth.me().then(u => {
      setIsAdmin(u?.role === 'admin');
      setIsScheduling(u?.role === 'scheduling');
      setIsPOOrderer(u?.role === 'po_orderer');
      setIsContractor(u?.role === 'contractor');
      setUserEmail(u?.email || '');
      // Record first sign-in if not yet set
      if (u && !u.first_sign_in_date) {
        base44.functions.invoke('recordFirstSignIn', {}).catch(() => {});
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

  const isUser = !isAdmin && !isScheduling && !isPOOrderer && !isContractor;

  const filterItem = (item) => {
    if (!item) return false;
    if (item.adminOnly && !isAdmin) return false;
    if (item.contractorOnly && !isContractor) return false;
    if (item.schedulingOrAdmin && !isScheduling && !isAdmin) return false;
    if (item.schedulingOrPOOrAdmin && !isScheduling && !isPOOrderer && !isAdmin) return false;
    if (item.hideFromSalesRep && isUser) return false;
    if (item.adminOrEstimator && isUser) return false;
    if (isPOOrderer && item.path && !['/', '/material-orders', '/materials-status', '/profile'].includes(item.path)) return false;
    if (isScheduling && item.path && !['/', '/scheduling', '/approvals', '/material-orders', '/customers', '/materials-status', '/profile'].includes(item.path)) return false;
    if (isContractor && item.path && !['/contractor-dashboard', '/profile'].includes(item.path)) return false;
    return true;
  };

  // Build visible nav groups, filtering items inside dropdowns
  const visibleGroups = NAV_GROUPS
    .filter(group => {
      if (group.adminOnly && !isAdmin) return false;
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
    <TourProvider>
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
          <nav className="hidden lg:flex items-center gap-1 flex-1 overflow-hidden">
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
          <div className="ml-auto flex items-center gap-2">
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
            <Outlet />
          </div>
        </main>

        <CommentSidebar />
      </div>
    </CommentSidebarProvider>
    </TourProvider>
  );
}