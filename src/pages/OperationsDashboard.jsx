import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { CalendarClock, FileText, Package, Building2, ArrowRight, AlertTriangle, ShieldCheck, BookOpen, Calendar, Users, BarChart2, FileSignature, Zap } from 'lucide-react';
import ProjectCalendar from '@/components/operations/ProjectCalendar';
import PaymentMilestonesSection from '@/components/operations/PaymentMilestonesSection';
import PipelineKPICards from '@/components/operations/PipelineKPICards';

const SCHEDULING_CARDS = [
  { title: 'Scopes & Scheduling', description: 'Manage project scopes, material completion and scheduling.', icon: CalendarClock, path: '/scheduling', color: 'bg-blue-100 text-blue-700' },
  { title: 'Subcontractor Report', description: 'View subcontractor performance and scopes', icon: FileText, path: '/contractor-report', color: 'bg-indigo-100 text-indigo-700' },
  { title: 'Subcontractors', description: 'Manage subcontractor contacts and information', icon: Building2, path: '/subcontractors', color: 'bg-cyan-100 text-cyan-700' },
];

const ESCALATIONS_WARRANTIES_CARDS = [
  { title: 'Escalations', description: 'Track and manage escalated project issues', icon: AlertTriangle, path: '/escalations', color: 'bg-orange-100 text-orange-700' },
  { title: 'Warranties', description: 'Manage customer warranties and claims', icon: ShieldCheck, path: '/warranties', color: 'bg-emerald-100 text-emerald-700' },
];

const PURCHASING_CARDS = [
  { title: 'Purchasing Hub', description: 'Material orders, PO tracking, vendors, invoice reconciliation & more — all in one place', icon: Package, path: '/purchasing', color: 'bg-emerald-100 text-emerald-700' },
];

const LEADS_CUSTOMERS_CARDS = [
  { title: 'Leads', description: 'Track and manage incoming sales leads', icon: Users, path: '/leads', color: 'bg-violet-100 text-violet-700' },
  { title: 'Customers', description: 'View and manage customer profiles', icon: Building2, path: '/customers', color: 'bg-pink-100 text-pink-700' },
];

const QUOTES_CARDS = [
  { title: 'Quotes', description: 'Manage all quotes across the pipeline', icon: FileText, path: '/', color: 'bg-sky-100 text-sky-700' },
  { title: 'Signed Contracts', description: 'View uploaded signed contract documents', icon: FileSignature, path: '/signed-contracts', color: 'bg-teal-100 text-teal-700' },
  { title: 'Quote Engagement', description: 'Track customer quote views and engagement activity', icon: Zap, path: '/quote-engagement', color: 'bg-amber-100 text-amber-700' },
];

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

export default function OperationsDashboard() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isScheduling = user?.role === 'scheduling';
  const isPOOrderer = user?.role === 'po_orderer';
  const isFinance = user?.role === 'finance';
  const isDataAdmin = user?.role === 'data_admin';

  const showScheduling = isAdmin || isScheduling || isFinance || isDataAdmin;
  const showPurchasing = isAdmin || isPOOrderer || isFinance || isScheduling || isDataAdmin;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Operations Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Central hub for scheduling and purchasing operations</p>
      </div>

      {/* Pipeline KPI Cards */}
      <PipelineKPICards />

      {showScheduling && (
        <>
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-blue-600" />
              <h2 className="text-lg font-semibold">Scheduling & Subcontractors</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {SCHEDULING_CARDS.map(card => <NavCard key={card.path} {...card} />)}
            </div>
          </section>

          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-orange-500" />
              <h2 className="text-lg font-semibold">Escalations & Warranties</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {ESCALATIONS_WARRANTIES_CARDS.map(card => <NavCard key={card.path} {...card} />)}
            </div>
          </section>
        </>
      )}

      {showPurchasing && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-emerald-600" />
            <h2 className="text-lg font-semibold">Purchasing</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {PURCHASING_CARDS.map(card => <NavCard key={card.path} {...card} />)}
          </div>
        </section>
      )}



      {/* Leads & Customers + Quotes Hub */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-violet-600" />
          <h2 className="text-lg font-semibold">Leads, Customers & Quotes</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[...LEADS_CUSTOMERS_CARDS, ...QUOTES_CARDS].map(card => <NavCard key={card.path} {...card} />)}
        </div>
      </section>

      {/* Payment Milestones */}
      {showScheduling && (
        <PaymentMilestonesSection />
      )}

      {/* Project Calendar */}
      {(showScheduling || isPOOrderer) && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-semibold">Project Calendar</h2>
            <span className="text-xs text-muted-foreground">— Trade start dates for all active sold projects</span>
          </div>
          <ProjectCalendar />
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
        </div>
      </section>

    </div>
  );
}