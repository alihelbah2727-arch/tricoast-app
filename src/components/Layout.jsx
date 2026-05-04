import React, { useState, useEffect, useRef } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { LayoutDashboard, ShieldCheck, Users, UserCheck, Menu, X, LogOut, Settings, BarChart2, FileText, UserCircle, HardHat, AlertTriangle, DollarSign, CalendarClock, PackageSearch, FileSignature, BellRing, Building2, ChevronDown, UserCircle2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import NotificationBell from '@/components/NotificationBell';
import { CommentSidebarProvider } from '@/lib/CommentSidebarContext';
import CommentSidebar from '@/components/CommentSidebar';
import { TourProvider } from '@/components/onboarding/TourController';

const allNavItems = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/scheduling', label: 'Scheduling', icon: CalendarClock, schedulingOrAdmin: true },
  { path: '/payment-alerts', label: 'Payment Alerts', icon: BellRing, schedulingOrPOOrAdmin: true },
  { path: '/materials-status', label: 'Materials Status', icon: PackageSearch },
  { path: '/signed-contracts', label: 'Signed Contracts', icon: FileSignature },
  { path: '/leads', label: 'Leads', icon: UserCheck, hideFromSalesRep: true },
  { path: '/customers', label: 'Customers', icon: Users },
  { path: '/approvals', label: 'Approvals', icon: ShieldCheck, adminOrEstimator: true },
  { path: '/material-orders', label: 'Material Orders', icon: FileText },
  { path: '/vendors', label: 'Vendors', icon: Building2, adminOnly: true },
  { path: '/receipts', label: 'Receipt Breakdown', icon: FileText, adminOnly: true },
  { path: '/sales-reps', label: 'Sales Reps', icon: UserCircle2, adminOnly: true },
  { path: '/users', label: 'Users', icon: Users, adminOnly: true },
  { path: '/reporting', label: 'Reporting', icon: BarChart2, adminOnly: true },
  { path: '/contractor-report', label: 'Contractor Report', icon: HardHat, adminOnly: true },
  { path: '/overdue-payments', label: 'Overdue Payments', icon: AlertTriangle, adminOnly: true },
  { path: '/payment-summary', label: 'Payment Summary', icon: DollarSign, adminOnly: true },
  { path: '/settings', label: 'Settings', icon: Settings, adminOnly: true },
  { path: '/profile', label: 'My Profile', icon: UserCircle },
];

// Items always shown in top bar (up to this many before overflow into "More")
const PRIMARY_COUNT = 5;

export default function Layout() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isScheduling, setIsScheduling] = useState(false);
  const [isPOOrderer, setIsPOOrderer] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const moreRef = useRef(null);
  const moreButtonRef = useRef(null);
  const [moreDropdownPos, setMoreDropdownPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    base44.auth.me().then(u => {
      setIsAdmin(u?.role === 'admin');
      setIsScheduling(u?.role === 'scheduling');
      setIsPOOrderer(u?.role === 'po_orderer');
      setUserEmail(u?.email || '');
    });
  }, []);

  // Close "More" dropdown on outside click
  useEffect(() => {
    const handler = (e) => {
      if (moreRef.current && !moreRef.current.contains(e.target)) setMoreOpen(false);
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  const isUser = !isAdmin && !isScheduling && !isPOOrderer;

  const navItems = allNavItems.filter(item => {
    if (item.adminOnly && !isAdmin) return false;
    if (item.schedulingOrAdmin && !isScheduling && !isAdmin) return false;
    if (item.schedulingOrPOOrAdmin && !isScheduling && !isPOOrderer && !isAdmin) return false;
    if (item.hideFromSalesRep && isUser) return false;
    if (item.adminOrEstimator && isUser) return false;
    if (isPOOrderer && !['/', '/material-orders', '/materials-status', '/profile'].includes(item.path)) return false;
    if (isScheduling && !['/', '/scheduling', '/approvals', '/material-orders', '/customers', '/materials-status', '/profile'].includes(item.path)) return false;
    return true;
  });

  const primaryItems = navItems.slice(0, PRIMARY_COUNT);
  const overflowItems = navItems.slice(PRIMARY_COUNT);
  const isOverflowActive = overflowItems.some(i => i.path === location.pathname);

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
            {primaryItems.map(item => {
              const active = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all whitespace-nowrap ${
                    active
                      ? 'bg-primary text-primary-foreground shadow shadow-primary/25'
                      : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                  }`}
                >
                  <item.icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </Link>
              );
            })}

            {/* More dropdown */}
            {overflowItems.length > 0 && (
              <div className="relative" ref={moreRef}>
                <button
                  ref={moreButtonRef}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!moreOpen && moreButtonRef.current) {
                      const rect = moreButtonRef.current.getBoundingClientRect();
                      setMoreDropdownPos({ top: rect.bottom + 8, left: rect.left });
                    }
                    setMoreOpen(v => !v);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-all whitespace-nowrap ${
                    isOverflowActive
                      ? 'bg-primary text-primary-foreground shadow shadow-primary/25'
                      : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                  }`}
                >
                  More <ChevronDown className={`w-3.5 h-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
                </button>
                {moreOpen && createPortal(
                  <div
                    style={{ position: 'fixed', top: moreDropdownPos.top, left: moreDropdownPos.left, zIndex: 99999 }}
                    className="w-52 bg-white border border-gray-200 rounded-lg shadow-2xl py-1"
                  >
                    {overflowItems.map(item => {
                      const active = location.pathname === item.path;
                      return (
                        <Link
                          key={item.path}
                          to={item.path}
                          onClick={() => setMoreOpen(false)}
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
            )}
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
              {navItems.map(item => {
                const active = location.pathname === item.path;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-5 py-3 text-sm font-medium transition-all ${
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                    }`}
                  >
                    <item.icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                );
              })}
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