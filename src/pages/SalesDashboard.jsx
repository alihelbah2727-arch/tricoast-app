import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import {
  UserCheck, Users, FileText, FileSignature, TrendingUp, BarChart2,
  ArrowRight, Star, Target, BookOpen, Library
} from 'lucide-react';

import WinLossChart from '@/components/sales/WinLossChart';
import CommissionTracker from '@/components/sales/CommissionTracker';

function NavCard({ title, description, icon: Icon, path, color }) {
  const navigate = useNavigate();
  return (
    <Card
      className="p-6 flex flex-col gap-4 cursor-pointer hover:shadow-md transition-shadow group"
      onClick={() => navigate(path)}
    >
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${color}`}>
        <Icon className="w-6 h-6" />
      </div>
      <div className="flex-1">
        <h3 className="font-semibold text-base">{title}</h3>
        <p className="text-sm text-muted-foreground mt-1">{description}</p>
      </div>
      <div className="flex items-center text-xs font-medium text-primary gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        Open <ArrowRight className="w-3.5 h-3.5" />
      </div>
    </Card>
  );
}

const LEADS_CUSTOMERS_CARDS = [
  { title: 'Leads', description: 'Track and manage inbound leads and follow-ups.', icon: UserCheck, path: '/leads', color: 'bg-blue-100 text-blue-700' },
  { title: 'Customers', description: 'View and manage all customer records.', icon: Users, path: '/customers', color: 'bg-indigo-100 text-indigo-700' },
];

const QUOTES_CONTRACTS_CARDS = [
  { title: 'Quotes', description: 'Create, view, and manage all project quotes.', icon: FileText, path: '/', color: 'bg-amber-100 text-amber-700' },
  { title: 'Signed Contracts', description: 'View and manage all signed customer contracts.', icon: FileSignature, path: '/signed-contracts', color: 'bg-emerald-100 text-emerald-700' },
  { title: 'Quote Engagement', description: 'Track customer engagement and lead temperature on sent quotes.', icon: Star, path: '/quote-engagement', color: 'bg-purple-100 text-purple-700' },
];

const PERFORMANCE_CARDS = [
  { title: 'Lead Performance', description: 'Analyse lead volume, conversion and rep performance.', icon: TrendingUp, path: '/lead-performance', color: 'bg-rose-100 text-rose-700' },
  { title: 'Reporting', description: 'View financial reports, commissions and profitability.', icon: BarChart2, path: '/reporting', color: 'bg-cyan-100 text-cyan-700' },
];

const MANAGER_OVERVIEW_CARDS = [
  { title: 'Sales Manager', description: 'High-level pipeline overview for sales managers.', icon: Target, path: '/sales-manager', color: 'bg-orange-100 text-orange-700' },
];

export default function SalesDashboard() {
  const { user } = useAuth();
  const role = user?.role;
  const isAdmin = role === 'admin';
  const isSalesManager = role === 'sales_manager';
  const isDataAdmin = role === 'data_admin';

  const isSalesRep = role === 'user';
  const showPerformance = isAdmin || isSalesManager;
  const showQuotesContracts = !isDataAdmin;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Sales Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Central hub for leads, customers, quotes and performance</p>
      </div>

      {/* Leads & Customers */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-blue-600" />
          <h2 className="text-lg font-semibold">Leads &amp; Customers</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {LEADS_CUSTOMERS_CARDS.map(card => <NavCard key={card.path} {...card} />)}
        </div>
      </section>

      {/* Quotes & Contracts */}
      {showQuotesContracts && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-amber-600" />
            <h2 className="text-lg font-semibold">Quotes &amp; Contracts</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {QUOTES_CONTRACTS_CARDS.map(card => <NavCard key={card.path} {...card} />)}
          </div>
        </section>
      )}

      {/* Manager Overview */}
      {showPerformance && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Target className="w-5 h-5 text-orange-600" />
            <h2 className="text-lg font-semibold">Manager Overview</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {MANAGER_OVERVIEW_CARDS.map(card => <NavCard key={card.path} {...card} />)}
          </div>
        </section>
      )}

      {/* SOPs & Training */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-orange-500" />
          <h2 className="text-lg font-semibold">SOPs &amp; Training</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <NavCard
            title="Standard Operating Procedures"
            description="View your role-specific SOPs, workflows, and training guides."
            icon={BookOpen}
            path="/system-docs"
            color="bg-orange-100 text-orange-700"
          />
          <NavCard
            title="Template Library"
            description="Browse and reuse saved renovation quote templates."
            icon={Library}
            path="/template-library"
            color="bg-teal-100 text-teal-700"
          />
        </div>
      </section>

      {/* Commission Tracker — Consultants only */}
      {isSalesRep && (
        <section>
          <CommissionTracker />
        </section>
      )}

      {/* Win / Loss Analysis */}
      {showPerformance && (
        <section className="space-y-4">
          <WinLossChart />
        </section>
      )}

      {/* Performance */}
      {showPerformance && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-rose-600" />
            <h2 className="text-lg font-semibold">Performance</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {PERFORMANCE_CARDS.map(card => <NavCard key={card.path} {...card} />)}
          </div>
        </section>
      )}
    </div>
  );
}