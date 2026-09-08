import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { CalendarClock, Building2, ArrowRight, AlertTriangle, ShieldCheck, BookOpen } from 'lucide-react';
import MaterialCostBalanceWidget from '@/components/materialorders/MaterialCostBalanceWidget';

const SCHEDULING_CARDS = [
  { title: 'Subcontractors', description: 'Manage subcontractor contacts and information', icon: Building2, path: '/subcontractors', color: 'bg-cyan-100 text-cyan-700' },
];

const ESCALATIONS_WARRANTIES_CARDS = [
  { title: 'Escalations', description: 'Track and manage escalated project issues', icon: AlertTriangle, path: '/escalations', color: 'bg-orange-100 text-orange-700' },
  { title: 'Warranties', description: 'Manage customer warranties and claims', icon: ShieldCheck, path: '/warranties', color: 'bg-emerald-100 text-emerald-700' },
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
  const isFinance = user?.role === 'finance' || user?.role === 'contract_admin';
  const isDataAdmin = user?.role === 'data_admin';

  const showScheduling = isAdmin || isScheduling || isFinance || isDataAdmin;
  const showMaterialBalance = isAdmin || isDataAdmin || isFinance;

  const { data: allSoldQuotes = [] } = useQuery({
    queryKey: ['ops-sold-quotes-material-balance'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-quote_date', 2000),
    enabled: showMaterialBalance,
    staleTime: 300000,
  });

  const { data: allMaterialLines = [] } = useQuery({
    queryKey: ['ops-material-lines-balance'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 2000),
    enabled: showMaterialBalance,
    staleTime: 300000,
  });

  const groupedMaterials = useMemo(() => {
    const groups = {};
    allMaterialLines.forEach(m => {
      if (!groups[m.quote_id]) groups[m.quote_id] = [];
      groups[m.quote_id].push(m);
    });
    return groups;
  }, [allMaterialLines]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Operations Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Central hub for scheduling and purchasing operations</p>
      </div>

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



      {showMaterialBalance && (
        <section className="space-y-4">
          <MaterialCostBalanceWidget quotes={allSoldQuotes} groupedMaterials={groupedMaterials} />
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