import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Package, PackageSearch, CheckCircle, Building2, ArrowRight } from 'lucide-react';

const PURCHASING_CARDS = [
  { title: 'Material Orders', description: 'View and manage all material purchase orders', icon: Package, path: '/material-orders', color: 'bg-emerald-100 text-emerald-700' },
  { title: 'Materials Status', description: 'Track the delivery status of ordered materials', icon: PackageSearch, path: '/materials-status', color: 'bg-teal-100 text-teal-700' },
  { title: 'Arrived Materials', description: 'Review materials that have arrived on site', icon: CheckCircle, path: '/arrived-materials', color: 'bg-green-100 text-green-700' },
  { title: 'Vendors', description: 'Add and manage all vendors and tie them into POs', icon: Building2, path: '/vendors', color: 'bg-cyan-100 text-cyan-700' },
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
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Purchasing</h1>
        <p className="text-sm text-muted-foreground mt-1">Material orders, delivery tracking, and vendor management</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {PURCHASING_CARDS.map(card => <NavCard key={card.path} {...card} />)}
      </div>
    </div>
  );
}