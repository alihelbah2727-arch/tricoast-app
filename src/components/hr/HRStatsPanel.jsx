import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Users, HardHat, AlertTriangle, Building2 } from 'lucide-react';

export default function HRStatsPanel() {
  // Each figure is counted by the read itself, so no full roster crosses the wire.
  const { data: activeEmployees = 0 } = useQuery({
    queryKey: ['hr-active-employees'],
    queryFn: () => base44.entities.Employee.count({ status: 'Active' }),
  });

  const { data: activeInstallers = 0 } = useQuery({
    queryKey: ['hr-active-installers'],
    queryFn: () => base44.entities.Installer.count({ is_active: true, is_restricted: { $ne: true } }),
  });

  const { data: restrictedInstallers = 0 } = useQuery({
    queryKey: ['hr-restricted-installers'],
    queryFn: () => base44.entities.Installer.count({ is_restricted: true }),
  });

  const { data: subcontractors = [] } = useQuery({
    queryKey: ['hr-portal-subcontractors'],
    queryFn: () => base44.entities.Subcontractor.list(null, 500),
  });

  const { data: expiringCreds = 0 } = useQuery({
    queryKey: ['hr-expiring-credentials'],
    queryFn: () => {
      const today = new Date();
      const in30Days = new Date();
      in30Days.setDate(today.getDate() + 30);
      return base44.entities.VendorCredential.count({
        expiry_date: { $gte: today.toISOString(), $lte: in30Days.toISOString() },
      });
    },
  });

  const activeSubcontractors = subcontractors.filter(s => s.is_active !== false && !s.parent_subcontractor_id).length;

  const stats = [
    { label: 'Active Employees', value: activeEmployees, icon: Users, color: 'bg-blue-50 text-blue-700' },
    { label: 'Active Installers', value: activeInstallers, icon: HardHat, color: 'bg-emerald-50 text-emerald-700' },
    { label: 'Active Subcontractors', value: activeSubcontractors, icon: Building2, color: 'bg-cyan-50 text-cyan-700' },
    { label: 'Restricted Installers', value: restrictedInstallers, icon: AlertTriangle, color: 'bg-red-50 text-red-700' },
    { label: 'Credentials Expiring (30d)', value: expiringCreds, icon: AlertTriangle, color: 'bg-amber-50 text-amber-700' },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
      {stats.map(({ label, value, icon: Icon, color }) => (
        <div key={label} className="bg-card border border-border rounded-xl p-4 flex items-center gap-4">
          <div className={`rounded-lg p-2.5 ${color}`}>
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <p className="text-2xl font-bold text-foreground">{value}</p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
        </div>
      ))}
    </div>
  );
}