import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CalendarClock, FileText, Package, PackageSearch, Building2, ArrowRight, AlertTriangle, ShieldCheck, CheckCircle, HardHat, CalendarPlus } from 'lucide-react';
import JobActivityFeed from '@/components/JobActivityFeed';

const SCHEDULING_CARDS = [
  { title: 'Scopes & Scheduling', description: 'Manage project scopes, material completion and scheduling.', icon: CalendarClock, path: '/scheduling', color: 'bg-blue-100 text-blue-700' },
  { title: 'Contractor Report', description: 'View contractor performance and scopes', icon: FileText, path: '/contractor-report', color: 'bg-indigo-100 text-indigo-700' },
  { title: 'Contractors', description: 'Add, edit and manage all contractors on file', icon: HardHat, path: '/contractors', color: 'bg-violet-100 text-violet-700' },
  { title: 'Subcontractors', description: 'Manage subcontractor contacts and information', icon: Building2, path: '/vendors', color: 'bg-cyan-100 text-cyan-700' },
];

const ESCALATIONS_WARRANTIES_CARDS = [
  { title: 'Escalations', description: 'Track and manage escalated project issues', icon: AlertTriangle, path: '/escalations', color: 'bg-orange-100 text-orange-700' },
  { title: 'Warranties', description: 'Manage customer warranties and claims', icon: ShieldCheck, path: '/warranties', color: 'bg-emerald-100 text-emerald-700' },
];

const PURCHASING_CARDS = [
  { title: 'Material Orders', description: 'View and manage all material purchase orders', icon: Package, path: '/material-orders', color: 'bg-emerald-100 text-emerald-700' },
  { title: 'Materials Status', description: 'Track the delivery status of ordered materials', icon: PackageSearch, path: '/materials-status', color: 'bg-teal-100 text-teal-700' },
  { title: 'Arrived Materials', description: 'Review materials that have arrived on site', icon: CheckCircle, path: '/arrived-materials', color: 'bg-green-100 text-green-700' },
  { title: 'Vendors', description: 'Add and manage all vendors and tie them into POs', icon: Building2, path: '/purchasing-vendors', color: 'bg-cyan-100 text-cyan-700' },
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

  const showScheduling = isAdmin || isScheduling || isFinance;
  const showPurchasing = isAdmin || isPOOrderer || isFinance || isScheduling || isDataAdmin;
  const dataAdminOnly = isDataAdmin && !isAdmin && !isScheduling && !isPOOrderer && !isFinance;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Operations Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Central hub for scheduling and purchasing operations</p>
      </div>

      {/* Action Items + Job Stages */}
      {!dataAdminOnly && <JobActivityFeed limit={10} showQuoteStages={true} showActivityLog={false} />}

      {showScheduling && (
        <>
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-blue-600" />
                <h2 className="text-lg font-semibold">Scopes, Scheduling & Subcontractors</h2>
              </div>
              <Button
                variant="outline"
                className="gap-2 text-sm"
                onClick={() => window.open('https://calendar.google.com/calendar/r/eventedit?text=Site+Visit&details=Contractor+site+visit', '_blank')}
              >
                <CalendarPlus className="w-4 h-4 text-blue-600" />
                Book Site Visit
              </Button>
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

      {dataAdminOnly && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <HardHat className="w-5 h-5 text-violet-600" />
            <h2 className="text-lg font-semibold">Contractors</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <NavCard {...SCHEDULING_CARDS.find(c => c.path === '/contractors')} />
          </div>
        </section>
      )}

      {/* Recent Activity Log */}
      {!dataAdminOnly && <JobActivityFeed showQuoteStages={false} showActivityLog={true} />}
    </div>
  );
}