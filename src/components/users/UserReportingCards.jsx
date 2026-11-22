import { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Users, UserCheck, UserX, MapPin } from 'lucide-react';

const ROLE_LABELS = {
  user: 'Consultant',
  sales_manager: 'Sales Manager',
  scheduling: 'Scheduling',
  po_orderer: 'PO Orderer',
  project_manager: 'Project Manager',
  senior_project_manager: 'Senior Project Manager',
  contractor: 'Contractor',
  finance: 'Finance',
  admin: 'Admin',
};

export default function UserReportingCards({ users, activeRoleFilter, onRoleFilter, onPendingClick }) {
  const stats = useMemo(() => {
    const total = users.length;
    const active = users.filter(u => u.first_sign_in_date).length;
    const pending = users.filter(u => !u.first_sign_in_date).length;

    const byRole = {};
    users.forEach(u => {
      const role = ROLE_LABELS[u.role] || u.role || 'Unknown';
      byRole[role] = (byRole[role] || 0) + 1;
    });

    const byRegion = {};
    users.forEach(u => {
      if (u.region) byRegion[u.region] = (byRegion[u.region] || 0) + 1;
    });

    return { total, active, pending, byRole, byRegion };
  }, [users]);

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      <Card className="p-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <Users className="w-4 h-4 text-primary" />
          </div>
          <span className="text-sm font-medium text-muted-foreground">Total Users</span>
        </div>
        <p className="text-3xl font-bold">{stats.total}</p>
      </Card>

      <Card className="p-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="p-2 rounded-lg bg-emerald-100">
            <UserCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <span className="text-sm font-medium text-muted-foreground">Signed In</span>
        </div>
        <p className="text-3xl font-bold text-emerald-600">{stats.active}</p>
        <p className="text-xs text-muted-foreground mt-1">
          {stats.total > 0 ? Math.round((stats.active / stats.total) * 100) : 0}% of users
        </p>
      </Card>

      <Card className={`p-4 ${onPendingClick ? 'cursor-pointer hover:shadow-md hover:border-amber-300 transition-all' : ''}`} onClick={onPendingClick}>
        <div className="flex items-center gap-3 mb-3">
          <div className="p-2 rounded-lg bg-amber-100">
            <UserX className="w-4 h-4 text-amber-600" />
          </div>
          <span className="text-sm font-medium text-muted-foreground">Pending Sign-in</span>
        </div>
        <p className="text-3xl font-bold text-amber-600">{stats.pending}</p>
        <p className="text-xs text-muted-foreground mt-1">Invite sent, not yet logged in{onPendingClick ? ' · click to view' : ''}</p>
      </Card>

      <Card className="p-4">
        <div className="flex items-center gap-3 mb-3">
          <div className="p-2 rounded-lg bg-blue-100">
            <MapPin className="w-4 h-4 text-blue-600" />
          </div>
          <span className="text-sm font-medium text-muted-foreground">By Region</span>
        </div>
        <div className="space-y-1">
          {Object.entries(stats.byRegion).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([region, count]) => (
            <div key={region} className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground truncate">{region}</span>
              <span className="font-semibold ml-2">{count}</span>
            </div>
          ))}
          {Object.keys(stats.byRegion).length === 0 && (
            <p className="text-xs text-muted-foreground">No regions assigned</p>
          )}
        </div>
      </Card>

      <Card className="p-4 col-span-2 lg:col-span-4">
        <p className="text-sm font-medium text-muted-foreground mb-3">Role Breakdown</p>
        <div className="flex flex-wrap gap-2">
          {activeRoleFilter !== 'All' && (
            <button
              onClick={() => onRoleFilter?.('All')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors"
            >
              ✕ Clear filter
            </button>
          )}
          {Object.entries(stats.byRole).sort((a, b) => b[1] - a[1]).map(([role, count]) => {
            const isActive = activeRoleFilter === role;
            return (
              <button
                key={role}
                onClick={() => onRoleFilter?.(isActive ? 'All' : role)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-secondary text-secondary-foreground ring-2 ring-secondary/50'
                    : 'bg-muted text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                }`}
              >
                <span>{role}</span>
                <span className="bg-background rounded-full w-5 h-5 flex items-center justify-center text-[10px] font-bold">{count}</span>
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}