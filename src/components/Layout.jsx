import React, { useState, useEffect } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, ShieldCheck, Users, UserCheck, Menu, X, LogOut, Settings, BarChart2, FileText, UserCircle, HardHat, AlertTriangle, DollarSign, CalendarClock, PackageSearch, FileSignature, BellRing, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import NotificationBell from '@/components/NotificationBell';
import { CommentSidebarProvider } from '@/lib/CommentSidebarContext';
import CommentSidebar from '@/components/CommentSidebar';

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
  { path: '/users', label: 'Users', icon: Users, adminOnly: true },
  { path: '/reporting', label: 'Reporting', icon: BarChart2, adminOnly: true },
  { path: '/contractor-report', label: 'Contractor Report', icon: HardHat, adminOnly: true },
  { path: '/overdue-payments', label: 'Overdue Payments', icon: AlertTriangle, adminOnly: true },
  { path: '/payment-summary', label: 'Payment Summary', icon: DollarSign, adminOnly: true },
  { path: '/settings', label: 'Settings', icon: Settings, adminOnly: true },
  { path: '/profile', label: 'My Profile', icon: UserCircle },
];

export default function Layout() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isScheduling, setIsScheduling] = useState(false);
  const [isPOOrderer, setIsPOOrderer] = useState(false);
  const [userEmail, setUserEmail] = useState('');

  useEffect(() => {
    base44.auth.me().then(u => {
      setIsAdmin(u?.role === 'admin');
      setIsScheduling(u?.role === 'scheduling');
      setIsPOOrderer(u?.role === 'po_orderer');
      setUserEmail(u?.email || '');
    });
  }, []);

  const isUser = !isAdmin && !isScheduling && !isPOOrderer; // sales rep role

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

  return (
    <CommentSidebarProvider>
    <div className="min-h-screen bg-background flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 bg-secondary text-secondary-foreground fixed inset-y-0 left-0 z-30">
        <div className="p-6 border-b border-sidebar-border">
          <h1 className="text-xl font-bold tracking-tight">
            <span className="text-primary">Tri Coast</span> OS
          </h1>
          <p className="text-xs text-sidebar-foreground/60 mt-1">Quote Management</p>
        </div>
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map(item => {
            const active = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/25'
                    : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                }`}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="p-4 border-t border-sidebar-border space-y-1">
          <div className="flex items-center justify-between px-2 pb-1">
            <NotificationBell userEmail={userEmail} />
          </div>
          <button
            onClick={() => base44.auth.logout()}
            className="flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium text-sidebar-foreground/50 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-all w-full"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile header */}
      <div className="lg:hidden fixed top-0 left-0 right-0 h-14 bg-secondary text-secondary-foreground flex items-center px-4 z-40 shadow-lg">
        <button onClick={() => setMobileOpen(!mobileOpen)} className="p-2">
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
        <h1 className="text-lg font-bold ml-3">
          <span className="text-primary">Tri Coast</span> OS
        </h1>
        <div className="ml-auto">
          <NotificationBell userEmail={userEmail} />
        </div>
      </div>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-30 bg-black/50" onClick={() => setMobileOpen(false)}>
          <aside className="w-64 bg-secondary h-full pt-16 p-4" onClick={e => e.stopPropagation()}>
            <nav className="space-y-1">
              {navItems.map(item => {
                const active = location.pathname === item.path;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-sidebar-foreground/70 hover:bg-sidebar-accent'
                    }`}
                  >
                    <item.icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main content */}
      <main className="flex-1 lg:ml-64 pt-14 lg:pt-0">
        <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
          <Outlet />
        </div>
      </main>

      <CommentSidebar />
    </div>
    </CommentSidebarProvider>
  );
}