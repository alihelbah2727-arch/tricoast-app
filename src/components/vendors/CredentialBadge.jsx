import React from 'react';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, CheckCircle2, XCircle, Infinity, Award } from 'lucide-react';

const statusConfig = {
  'Active':           { color: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
  'Expiring Soon':    { color: 'bg-amber-50 text-amber-700 border-amber-200',       icon: AlertTriangle },
  'Expired':          { color: 'bg-red-50 text-red-700 border-red-200',             icon: XCircle },
  'No Expiry':        { color: 'bg-slate-50 text-slate-600 border-slate-200',       icon: Infinity },
  'Home Depot Badged': { color: 'bg-blue-50 text-blue-700 border-blue-200',         icon: Award },
};

export default function CredentialBadge({ status }) {
  const cfg = statusConfig[status] || statusConfig['Active'];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${cfg.color}`}>
      <Icon className="w-3 h-3" />
      {status}
    </span>
  );
}