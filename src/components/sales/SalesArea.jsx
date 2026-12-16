import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { useManagerScope } from '@/lib/managerRegions';
import ManagerRegionSwitch from '@/components/ManagerRegionSwitch';
import { LayoutDashboard, Gauge, BarChart2, TrendingUp, FileSignature, Star } from 'lucide-react';

// New UI: Sales is one area (owner, 2026-12-14: "reporting and metrics should be part of the sales
// tab, it should all be tied in together"). One header and one row of tabs over every sales page:
// Overview (/sales), Metrics (/metrics), Reports (/reporting), and the detail views that used to
// sit on the old Sales page. Each tab keeps its own address, so links and bookmarks still work.

export function salesTabsFor(user) {
  const role = user?.role;
  const isAdmin = role === 'admin';
  const isSM = role === 'sales_manager';
  const isFinance = role === 'finance';
  // The roles whose menu has Sales (consultants are sent to Leads / My money instead).
  const sales = isAdmin || isSM || isFinance || role === 'data_admin';
  const metrics = isAdmin || isSM || isFinance || role === 'contract_admin' || role === 'data_admin' || role === 'scheduling' || role === 'consultant';
  // The same rule as the old Reporting menu entry: its reports are built on admin / finance access,
  // and a sales manager's reports are limited to their regions (none set = nothing to show).
  const reports = isAdmin || isFinance || (isSM && (user?.managed_regions || []).length > 0);
  return [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, to: '/sales', show: sales },
    { id: 'metrics', label: 'Metrics', icon: Gauge, to: '/metrics', show: metrics },
    { id: 'reports', label: 'Reports', icon: BarChart2, to: '/reporting', show: reports },
    { id: 'winloss', label: 'Win / Loss', icon: TrendingUp, to: '/sales?tab=winloss', show: isAdmin || isSM || role === 'data_admin' },
    { id: 'contracts', label: 'Signed contracts', icon: FileSignature, to: '/sales?tab=contracts', show: sales },
    { id: 'engagement', label: 'Quote engagement', icon: Star, to: '/sales?tab=engagement', show: sales },
  ].filter((t) => t.show);
}

function activeTab(location) {
  if (location.pathname.startsWith('/metrics')) return 'metrics';
  if (location.pathname.startsWith('/reporting')) return 'reports';
  const tab = new URLSearchParams(location.search).get('tab');
  return ['winloss', 'contracts', 'engagement'].includes(tab) ? tab : 'overview';
}

export default function SalesArea({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  const tabs = salesTabsFor(user);
  const current = activeTab(location);
  const scope = useManagerScope(user);
  // The region switch is shared by every manager page; here it belongs to the tabs that follow it.
  // Reports keeps its own region picker.
  const showSwitch = current === 'overview' || current === 'metrics';
  return (
    <div>
      <div className="mb-5 border-b border-border" data-testid="sales-area">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-2xl font-bold text-foreground">Sales</h1>
            <p className="text-sm text-muted-foreground">Results, metrics and reports in one place</p>
          </div>
          {showSwitch && <ManagerRegionSwitch scope={scope} />}
        </div>
        <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Sales sections" data-testid="sales-tabs">
          {tabs.map((t) => {
            const Icon = t.icon;
            const on = current === t.id;
            return (
              <Link
                key={t.id}
                to={t.to}
                data-testid={`sales-tab-${t.id}`}
                aria-current={on ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors ${on ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
              >
                <Icon className="h-4 w-4" /> {t.label}
              </Link>
            );
          })}
        </nav>
      </div>
      {children}
    </div>
  );
}
