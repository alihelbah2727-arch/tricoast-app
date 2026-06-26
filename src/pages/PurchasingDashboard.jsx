import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Package, PackageSearch, CheckCircle, ReceiptText, ClipboardList, Building2, ArrowRight, TrendingUp, Clock, AlertTriangle } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

const NAV_CARDS = [
  { title: 'Material Orders', description: 'Create and manage all material purchase orders', icon: Package, path: '/material-orders', color: 'bg-emerald-100 text-emerald-700' },
  { title: 'PO Tracking', description: 'Monitor purchase orders from creation to delivery', icon: ClipboardList, path: '/po-tracking', color: 'bg-blue-100 text-blue-700' },
  { title: 'Materials Status', description: 'Track the delivery status of ordered materials', icon: PackageSearch, path: '/materials-status', color: 'bg-teal-100 text-teal-700' },
  { title: 'Arrived Materials', description: 'Review materials confirmed on site', icon: CheckCircle, path: '/arrived-materials', color: 'bg-green-100 text-green-700' },
  { title: 'Invoice Reconciliation', description: 'Compare PO amounts against received invoices', icon: ReceiptText, path: '/invoice-reconciliation', color: 'bg-purple-100 text-purple-700' },
  { title: 'Vendors', description: 'Manage vendors and tie them into purchase orders', icon: Building2, path: '/vendors', color: 'bg-cyan-100 text-cyan-700' },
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

export default function PurchasingDashboard() {
  const { data: orders = [] } = useQuery({
    queryKey: ['purchasing-dash-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 200),
  });

  const totalOrders = orders.length;
  const pending = orders.filter(o => o.status === 'sent' || o.status === 'confirmed').length;
  const received = orders.filter(o => o.status === 'received').length;
  const overdue = orders.filter(o =>
    o.expected_delivery_date &&
    o.status !== 'received' &&
    new Date(o.expected_delivery_date) < new Date()
  ).length;

  const stats = [
    { label: 'Total Orders', value: totalOrders, icon: Package, color: 'bg-blue-50 text-blue-600' },
    { label: 'In Progress', value: pending, icon: Clock, color: 'bg-amber-50 text-amber-600' },
    { label: 'Fully Received', value: received, icon: CheckCircle, color: 'bg-emerald-50 text-emerald-600' },
    { label: 'Overdue', value: overdue, icon: AlertTriangle, color: 'bg-red-50 text-red-600' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Purchasing</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage material orders, vendors, and invoice reconciliation</p>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map(s => {
          const Icon = s.icon;
          return (
            <Card key={s.label} className="p-4 flex items-center gap-3">
              <div className={`p-2.5 rounded-xl ${s.color}`}><Icon className="w-5 h-5" /></div>
              <div>
                <p className="text-xl font-bold">{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Nav cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {NAV_CARDS.map(card => <NavCard key={card.path} {...card} />)}
      </div>
    </div>
  );
}