import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Webhook, CheckCircle2, XCircle, Clock, RefreshCw, Info } from 'lucide-react';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatPersonName } from '@/lib/displayName';

const STATUS_CONFIG = {
  Received:  { color: 'bg-blue-50 text-blue-700 border-blue-200', icon: Clock },
  Validated: { color: 'bg-amber-50 text-amber-700 border-amber-200', icon: CheckCircle2 },
  Assigned:  { color: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
  Duplicate: { color: 'bg-purple-50 text-purple-700 border-purple-200', icon: RefreshCw },
  Failed:    { color: 'bg-red-50 text-red-700 border-red-200', icon: XCircle },
};

const STATUSES = ['Received', 'Validated', 'Assigned', 'Duplicate', 'Failed'];

function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.Received;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.color}`}>
      <Icon className="w-3 h-3" />
      {status}
    </span>
  );
}

function PayloadDialog({ log, open, onClose }) {
  if (!log) return null;
  let parsed = null;
  try { parsed = JSON.parse(log.raw_payload || '{}'); } catch { parsed = log.raw_payload; }
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Info className="w-5 h-5 text-primary" />
            Intake Log — {log.customer_name || 'Unknown'} ({log.booking_id || 'No Booking ID'})
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><span className="font-medium text-muted-foreground">Status:</span> <StatusBadge status={log.intake_status} /></div>
            <div><span className="font-medium text-muted-foreground">Received:</span> {log.created_date ? format(new Date(log.created_date), 'MMM d, yyyy HH:mm') : '—'}</div>
            <div><span className="font-medium text-muted-foreground">Store:</span> {log.store_number} {log.store_name}</div>
            <div><span className="font-medium text-muted-foreground">Region:</span> {log.region || '—'}</div>
            <div><span className="font-medium text-muted-foreground">Lead Type:</span> {log.lead_type || '—'}</div>
            <div><span className="font-medium text-muted-foreground">Assigned To:</span> {log.assigned_to_email || 'Unassigned'}</div>
            {log.assignment_failed && (
              <div className="col-span-2 p-2 bg-amber-50 border border-amber-200 rounded text-amber-700 text-xs">
                ⚠️ Auto-assignment failed — routed to admin for manual assignment
              </div>
            )}
            {log.error_message && (
              <div className="col-span-2 p-2 bg-red-50 border border-red-200 rounded text-red-700 text-xs">
                Error: {log.error_message}
              </div>
            )}
            {log.duplicate_of_lead_id && (
              <div className="col-span-2 text-xs text-purple-700">
                Duplicate of Lead ID: <code className="font-mono">{log.duplicate_of_lead_id}</code>
              </div>
            )}
            <div><span className="font-medium text-muted-foreground">Source IP:</span> <code className="text-xs">{log.source_ip || '—'}</code></div>
            <div><span className="font-medium text-muted-foreground">API Key (last 4):</span> <code className="text-xs">****{log.api_key_used}</code></div>
          </div>
          {log.raw_payload && (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase mb-2">Raw Payload</p>
              <pre className="bg-muted rounded-lg p-3 text-xs overflow-x-auto whitespace-pre-wrap break-all">
                {typeof parsed === 'object' ? JSON.stringify(parsed, null, 2) : log.raw_payload}
              </pre>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function HDLeadIntakeDashboard() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [regionFilter, setRegionFilter] = useState('All');
  const [storeFilter, setStoreFilter] = useState('All');
  const [leadTypeFilter, setLeadTypeFilter] = useState('All');
  const [consultantFilter, setConsultantFilter] = useState('All');
  const [selectedLog, setSelectedLog] = useState(null);

  const { data: logs = [], isLoading, refetch } = useQuery({
    queryKey: ['hd-intake-logs'],
    queryFn: () => base44.entities.HDLeadIntakeLog.list('-created_date', 500),
    refetchInterval: 60000,
  });

  const regions = ['All', ...Array.from(new Set(logs.map(l => l.region).filter(Boolean)))];
  const stores = ['All', ...Array.from(new Set(logs.map(l => l.store_number).filter(Boolean)))];
  const leadTypes = ['All', ...Array.from(new Set(logs.map(l => l.lead_type).filter(Boolean)))];
  const consultants = ['All', ...Array.from(new Set(logs.map(l => l.assigned_to_email).filter(Boolean)))];

  const filtered = logs.filter(l => {
    if (statusFilter !== 'All' && l.intake_status !== statusFilter) return false;
    if (regionFilter !== 'All' && l.region !== regionFilter) return false;
    if (storeFilter !== 'All' && l.store_number !== storeFilter) return false;
    if (leadTypeFilter !== 'All' && l.lead_type !== leadTypeFilter) return false;
    if (consultantFilter !== 'All' && l.assigned_to_email !== consultantFilter) return false;
    if (search) {
      const s = search.toLowerCase();
      return (
        l.customer_name?.toLowerCase().includes(s) ||
        l.customer_email?.toLowerCase().includes(s) ||
        l.booking_id?.includes(s) ||
        l.store_number?.includes(s) ||
        l.assigned_to_email?.toLowerCase().includes(s)
      );
    }
    return true;
  });

  const counts = STATUSES.reduce((acc, s) => {
    acc[s] = logs.filter(l => l.intake_status === s).length;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Home Depot API Leads</h1>
          <p className="text-sm text-muted-foreground mt-1">Automated lead intake log and status dashboard</p>
        </div>
        <Button variant="outline" onClick={() => refetch()} className="gap-2">
          <RefreshCw className="w-4 h-4" /> Refresh
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {STATUSES.map(s => {
          const cfg = STATUS_CONFIG[s];
          const Icon = cfg.icon;
          return (
            <Card
              key={s}
              className={`cursor-pointer transition-all border-2 ${statusFilter === s ? 'border-primary shadow-md' : 'border-transparent'}`}
              onClick={() => setStatusFilter(statusFilter === s ? 'All' : s)}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-muted-foreground">{s}</span>
                  <Icon className="w-4 h-4 text-muted-foreground" />
                </div>
                <p className="text-2xl font-bold">{counts[s] || 0}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Filters */}
      <div className="bg-card border rounded-xl p-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search name, email, booking ID..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-36"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Statuses</SelectItem>
              {STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={regionFilter} onValueChange={setRegionFilter}>
            <SelectTrigger className="w-44"><SelectValue placeholder="Region" /></SelectTrigger>
            <SelectContent>{regions.map(r => <SelectItem key={r} value={r}>{r === 'All' ? 'All Regions' : r}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={storeFilter} onValueChange={setStoreFilter}>
            <SelectTrigger className="w-32"><SelectValue placeholder="Store" /></SelectTrigger>
            <SelectContent>{stores.map(s => <SelectItem key={s} value={s}>{s === 'All' ? 'All Stores' : s}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={leadTypeFilter} onValueChange={setLeadTypeFilter}>
            <SelectTrigger className="w-44"><SelectValue placeholder="Lead Type" /></SelectTrigger>
            <SelectContent>{leadTypes.map(t => <SelectItem key={t} value={t}>{t === 'All' ? 'All Types' : t}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={consultantFilter} onValueChange={setConsultantFilter}>
            <SelectTrigger className="w-52"><SelectValue placeholder="Consultant" /></SelectTrigger>
            <SelectContent>{consultants.map(c => <SelectItem key={c} value={c}>{c === 'All' ? 'All Consultants' : c}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-card border rounded-xl p-12 text-center">
          <Webhook className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">No intake logs found</p>
          <p className="text-xs text-muted-foreground mt-2">Leads submitted via the HD API endpoint will appear here</p>
        </div>
      ) : (
        <div className="bg-card border rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Customer</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Booking ID</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Store</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Region</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Lead Type</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Assigned To</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Received</th>
                  <th className="px-4 py-3 w-16"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(log => (
                  <tr
                    key={log.id}
                    className="border-b border-border/50 hover:bg-muted/40 transition-colors cursor-pointer"
                    onClick={() => setSelectedLog(log)}
                  >
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <StatusBadge status={log.intake_status} />
                        {log.assignment_failed && (
                          <span className="text-xs text-amber-600">⚠ Needs assignment</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-sm">{log.customer_name || '—'}</div>
                      <div className="text-xs text-muted-foreground">{log.customer_email || log.customer_phone || ''}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-sm">{log.booking_id || '—'}</td>
                    <td className="px-4 py-3 text-sm">
                      <div className="font-medium">{log.store_number || '—'}</div>
                      <div className="text-xs text-muted-foreground">{log.store_name}</div>
                    </td>
                    <td className="px-4 py-3 text-sm">{log.region || '—'}</td>
                    <td className="px-4 py-3">
                      {log.lead_type ? (
                        <Badge variant="outline" className="text-xs">{log.lead_type}</Badge>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {log.assigned_to_name || log.assigned_to_email
                        ? <span>{formatPersonName(log.assigned_to_name) || log.assigned_to_email}</span>
                        : <span className="text-amber-600 font-medium">Unassigned</span>
                      }
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      {log.created_date ? format(new Date(log.created_date), 'MMM d, HH:mm') : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Button variant="ghost" size="icon" className="h-7 w-7">
                        <Info className="w-3.5 h-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 border-t bg-muted/30 text-xs text-muted-foreground">
            {filtered.length} of {logs.length} records
          </div>
        </div>
      )}

      <PayloadDialog log={selectedLog} open={!!selectedLog} onClose={() => setSelectedLog(null)} />
    </div>
  );
}