import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import EmergencyKillSwitchBanner from '@/components/security/EmergencyKillSwitchBanner';
import ReadOnlyModeBanner from '@/components/security/ReadOnlyModeBanner';
import { 
  Shield, 
  Search, 
  AlertCircle, 
  CheckCircle, 
  Lock, 
  Clock,
  Filter,
  Download,
  Users,
  Activity,
  Power,
  Unlock,
  Eye,
  EyeOff
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { formatPersonName } from '@/lib/displayName';

const EVENT_TYPE_CONFIG = {
  pin_verification_success: { 
    label: 'Successful Login', 
    icon: CheckCircle, 
    color: 'bg-emerald-500',
    textColor: 'text-emerald-700',
    bg: 'bg-emerald-50'
  },
  pin_verification_failed: { 
    label: 'Failed Attempt', 
    icon: AlertCircle, 
    color: 'bg-amber-500',
    textColor: 'text-amber-700',
    bg: 'bg-amber-50'
  },
  pin_lockout: { 
    label: 'Account Locked', 
    icon: Lock, 
    color: 'bg-red-500',
    textColor: 'text-red-700',
    bg: 'bg-red-50'
  },
  pin_bypass_enabled: { 
    label: 'Bypass Enabled', 
    icon: Shield, 
    color: 'bg-blue-500',
    textColor: 'text-blue-700',
    bg: 'bg-blue-50'
  },
  pin_bypass_disabled: { 
    label: 'Bypass Disabled', 
    icon: Shield, 
    color: 'bg-blue-500',
    textColor: 'text-blue-700',
    bg: 'bg-blue-50'
  },
  pin_changed: { 
    label: 'PIN Changed', 
    icon: Shield, 
    color: 'bg-purple-500',
    textColor: 'text-purple-700',
    bg: 'bg-purple-50'
  },
  login: { 
    label: 'Login', 
    icon: Clock, 
    color: 'bg-slate-500',
    textColor: 'text-slate-700',
    bg: 'bg-slate-50'
  },
  kill_switch_armed: { 
    label: 'Kill Switch Armed', 
    icon: Power, 
    color: 'bg-red-600',
    textColor: 'text-red-700',
    bg: 'bg-red-50'
  },
  kill_switch_released: { 
    label: 'Kill Switch Released', 
    icon: Unlock, 
    color: 'bg-emerald-600',
    textColor: 'text-emerald-700',
    bg: 'bg-emerald-50'
  },
  read_only_enabled: { 
    label: 'Read-Only Enabled', 
    icon: EyeOff, 
    color: 'bg-amber-600',
    textColor: 'text-amber-700',
    bg: 'bg-amber-50'
  },
  read_only_disabled: { 
    label: 'Read-Only Disabled', 
    icon: Eye, 
    color: 'bg-slate-500',
    textColor: 'text-slate-700',
    bg: 'bg-slate-50'
  },
};

const formatEST = (dateStr) => {
  if (!dateStr) return '-';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    month: 'short', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(dateStr));
};

export default function SecurityActivityLog() {
  const [searchEmail, setSearchEmail] = useState('');
  const [filterEventType, setFilterEventType] = useState('all');
  const [dateRange, setDateRange] = useState('all'); // all | today | 7d | 30d

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['securityAuditLogs', searchEmail, filterEventType, dateRange],
    queryFn: async () => {
      let query = {};
      if (searchEmail) {
        query.user_email = { $regex: searchEmail, $options: 'i' };
      }
      if (filterEventType !== 'all') {
        query.event_type = filterEventType;
      }
      if (dateRange !== 'all') {
        const now = new Date();
        let since;
        if (dateRange === 'today') {
          since = new Date(now); since.setHours(0, 0, 0, 0);
        } else {
          const days = dateRange === '7d' ? 7 : 30;
          since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
        }
        query.created_date = { $gte: since.toISOString() };
      }
      return await base44.entities.SecurityAuditLog.filter(query, '-created_date', 500);
    },
  });

  // Currently-live users: anyone whose auth-context heartbeat updated last_active_at within the last 3 minutes.
  const { data: users = [] } = useQuery({
    queryKey: ['liveUsers'],
    queryFn: async () => base44.entities.User.list(),
    refetchInterval: 30_000,
  });

  const now = Date.now();
  const LIVE_WINDOW_MS = 3 * 60 * 1000;
  const liveUsers = users
    .filter(u => u.last_active_at && (now - new Date(u.last_active_at).getTime()) < LIVE_WINDOW_MS)
    .sort((a, b) => new Date(b.last_active_at).getTime() - new Date(a.last_active_at).getTime());

  const handleExport = () => {
    const headers = ['Timestamp', 'User Email', 'User Name', 'Role', 'Event Type', 'Failed Attempts', 'Details'];
    const rows = logs.map(log => [
      log.created_date ? formatEST(log.created_date) : '',
      log.user_email,
      log.user_name || '',
      log.user_role || '',
      log.event_type,
      log.failed_attempts || 0,
      log.details || '',
    ]);
    
    const csvContent = [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `security-logs-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full">
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <Shield className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Security Activity Log</h1>
          <p className="text-sm text-muted-foreground">Track all authentication and security events</p>
        </div>
      </div>

      <EmergencyKillSwitchBanner />
      <ReadOnlyModeBanner />

      <Card className="p-6 mb-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-emerald-600" />
            <h2 className="text-sm font-semibold">Currently Online</h2>
            <Badge className="bg-emerald-500 text-white hover:bg-emerald-500">{liveUsers.length}</Badge>
          </div>
          <span className="text-xs text-muted-foreground">Active in the last 3 minutes</span>
        </div>
        {liveUsers.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2 flex items-center gap-2">
            <Users className="w-4 h-4" /> No active users right now.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {liveUsers.map(u => (
              <div key={u.id} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-100">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <div className="leading-tight">
                  <div className="text-sm font-medium">{formatPersonName(u.full_name) || u.email}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {u.email}{u.role ? ` · ${u.role}` : ''} · {formatDistanceToNow(new Date(u.last_active_at), { addSuffix: true })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-6 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
          <div className="space-y-2">
            <Label htmlFor="searchEmail">Search by Email</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                id="searchEmail"
                placeholder="user@example.com"
                value={searchEmail}
                onChange={(e) => setSearchEmail(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="filterType">Filter by Event Type</Label>
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-4 h-4 text-muted-foreground pointer-events-none" />
              <Select value={filterEventType} onValueChange={setFilterEventType}>
                <SelectTrigger id="filterType" className="w-full pl-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Events</SelectItem>
                  <SelectItem value="pin_verification_success">Successful Logins</SelectItem>
                  <SelectItem value="pin_verification_failed">Failed Attempts</SelectItem>
                  <SelectItem value="pin_lockout">Lockouts</SelectItem>
                  <SelectItem value="pin_changed">PIN Changes</SelectItem>
                  <SelectItem value="kill_switch_armed">Kill Switch Armed</SelectItem>
                  <SelectItem value="kill_switch_released">Kill Switch Released</SelectItem>
                  <SelectItem value="read_only_enabled">Read-Only Enabled</SelectItem>
                  <SelectItem value="read_only_disabled">Read-Only Disabled</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="dateRange">Date Range</Label>
            <div className="relative">
              <Clock className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-4 h-4 text-muted-foreground pointer-events-none" />
              <Select value={dateRange} onValueChange={setDateRange}>
                <SelectTrigger id="dateRange" className="w-full pl-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Time</SelectItem>
                  <SelectItem value="today">Today</SelectItem>
                  <SelectItem value="7d">Last 7 Days</SelectItem>
                  <SelectItem value="30d">Last 30 Days</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-end">
            <Button onClick={handleExport} variant="outline" className="gap-2 w-full">
              <Download className="w-4 h-4" />
              Export CSV
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 text-sm">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-emerald-500" />
            <span>Successful: {logs.filter(l => l.event_type === 'pin_verification_success').length}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-amber-500" />
            <span>Failed: {logs.filter(l => l.event_type === 'pin_verification_failed').length}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-red-500" />
            <span>Lockouts: {logs.filter(l => l.event_type === 'pin_lockout').length}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-red-600" />
            <span>Kill Switch: {logs.filter(l => l.event_type === 'kill_switch_armed' || l.event_type === 'kill_switch_released').length}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-amber-600" />
            <span>Read-Only: {logs.filter(l => l.event_type === 'read_only_enabled' || l.event_type === 'read_only_disabled').length}</span>
          </div>
        </div>
      </Card>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Timestamp</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Event</TableHead>
              <TableHead>Failed Attempts</TableHead>
              <TableHead>Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  <div className="flex justify-center">
                    <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
                  </div>
                </TableCell>
              </TableRow>
            ) : logs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                  No security events found
                </TableCell>
              </TableRow>
            ) : (
              logs.map((log) => {
                const config = EVENT_TYPE_CONFIG[log.event_type] || EVENT_TYPE_CONFIG.login;
                const Icon = config.icon;
                
                return (
                  <TableRow key={log.id}>
                    <TableCell className="font-mono text-sm">
                      {formatEST(log.created_date)}
                    </TableCell>
                    <TableCell>
                      <div>
                        <div className="font-medium">{log.user_email}</div>
                        {log.user_name && (
                          <div className="text-xs text-muted-foreground">{log.user_name}</div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="capitalize">
                        {log.user_role || 'N/A'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className={`flex items-center gap-2 px-2 py-1 rounded-md w-fit ${config.bg}`}>
                        <Icon className={`w-4 h-4 ${config.textColor}`} />
                        <span className={`text-sm font-medium ${config.textColor}`}>
                          {config.label}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {log.failed_attempts ? (
                        <Badge variant={log.failed_attempts >= 3 ? 'destructive' : 'secondary'}>
                          {log.failed_attempts}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-sm text-muted-foreground">
                      {log.details || '-'}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}