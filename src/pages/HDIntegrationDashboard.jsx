import { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RefreshCw, Search, Eye, Settings, Activity, Database, CheckCircle, XCircle, AlertCircle, Clock, ArrowDown, ArrowUp } from 'lucide-react';
import { format } from 'date-fns';

const STATUS_COLORS = {
  Received: 'bg-blue-100 text-blue-700',
  Validated: 'bg-cyan-100 text-cyan-700',
  Processed: 'bg-emerald-100 text-emerald-700',
  Duplicate: 'bg-slate-100 text-slate-600',
  Failed: 'bg-red-100 text-red-700',
  Queued: 'bg-amber-100 text-amber-700',
  Retrying: 'bg-orange-100 text-orange-700',
};

const INTERFACES = [
  'MI_LeadCreateSAM_oa_OB',
  'MI_LeadStatusSAM_oa_OB',
  'MI_SFIOrderCreateStatus_oa_OB',
  'MI_SurveyQuestionnaireSAM_oa_OB',
  'MI_SFIOrderCreate_oa_IB',
];

export default function HDIntegrationDashboard() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filterInterface, setFilterInterface] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterDir, setFilterDir] = useState('all');
  const [selectedLog, setSelectedLog] = useState(null);
  const [activeTab, setActiveTab] = useState('logs');

  const { data: logs = [], isLoading, refetch } = useQuery({
    queryKey: ['hdIntegrationLogs'],
    queryFn: () => base44.entities.HDIntegrationLog.list('-created_date', 200),
    refetchInterval: 30000,
  });

  const { data: configs = [], refetch: refetchConfigs } = useQuery({
    queryKey: ['hdIntegrationConfigs'],
    queryFn: () => base44.entities.HDIntegrationConfig.list(),
  });

  const { data: surveyQuestions = [] } = useQuery({
    queryKey: ['hdSurveyQuestions'],
    queryFn: () => base44.entities.HDSurveyQuestion.list('-created_date', 100),
  });

  // KPI metrics
  const metrics = useMemo(() => {
    const total = logs.length;
    const processed = logs.filter(l => l.processing_status === 'Processed').length;
    const failed = logs.filter(l => l.processing_status === 'Failed').length;
    const duplicates = logs.filter(l => l.processing_status === 'Duplicate').length;
    const avgDuration = logs.filter(l => l.duration_ms).reduce((s, l) => s + (l.duration_ms || 0), 0) / (logs.filter(l => l.duration_ms).length || 1);
    const today = logs.filter(l => l.created_date && new Date(l.created_date).toDateString() === new Date().toDateString()).length;
    return { total, processed, failed, duplicates, avgDuration: Math.round(avgDuration), today };
  }, [logs]);

  // Filtered logs
  const filteredLogs = useMemo(() => {
    return logs.filter(l => {
      if (filterInterface !== 'all' && l.interface_name !== filterInterface) return false;
      if (filterStatus !== 'all' && l.processing_status !== filterStatus) return false;
      if (filterDir !== 'all' && l.direction !== filterDir) return false;
      if (search) {
        const s = search.toLowerCase();
        return (l.hd_lead_id || '').toLowerCase().includes(s) ||
          (l.interface_name || '').toLowerCase().includes(s) ||
          (l.source_ip || '').includes(s) ||
          (l.error_message || '').toLowerCase().includes(s);
      }
      return true;
    });
  }, [logs, filterInterface, filterStatus, filterDir, search]);

  // Interface breakdown
  const byInterface = useMemo(() => {
    return INTERFACES.map(name => {
      const iLogs = logs.filter(l => l.interface_name === name);
      return {
        name, total: iLogs.length,
        processed: iLogs.filter(l => l.processing_status === 'Processed').length,
        failed: iLogs.filter(l => l.processing_status === 'Failed').length,
        lastActivity: iLogs[0]?.created_date || null,
      };
    });
  }, [logs]);

  const formatDuration = (ms) => ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Home Depot Integration</h1>
          <p className="text-sm text-muted-foreground">XML API Integration Monitoring — Compass OS ↔ Home Depot</p>
        </div>
        <Button variant="outline" onClick={() => { refetch(); refetchConfigs(); }} className="gap-2">
          <RefreshCw className="w-4 h-4" /> Refresh
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Logs', value: metrics.total, icon: <Database className="w-4 h-4 text-muted-foreground" /> },
          { label: 'Today', value: metrics.today, icon: <Activity className="w-4 h-4 text-blue-500" /> },
          { label: 'Processed', value: metrics.processed, icon: <CheckCircle className="w-4 h-4 text-emerald-500" /> },
          { label: 'Failed', value: metrics.failed, icon: <XCircle className="w-4 h-4 text-red-500" /> },
          { label: 'Duplicates', value: metrics.duplicates, icon: <AlertCircle className="w-4 h-4 text-slate-400" /> },
          { label: 'Avg. Duration', value: formatDuration(metrics.avgDuration), icon: <Clock className="w-4 h-4 text-amber-500" /> },
        ].map(m => (
          <Card key={m.label} className="p-3 flex flex-col gap-1">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">{m.icon}{m.label}</div>
            <div className="text-xl font-bold">{m.value}</div>
          </Card>
        ))}
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="logs">Integration Logs</TabsTrigger>
          <TabsTrigger value="interfaces">Interface Status</TabsTrigger>
          <TabsTrigger value="survey">Survey Questions</TabsTrigger>
          <TabsTrigger value="config">Configuration</TabsTrigger>
        </TabsList>

        {/* LOGS TAB */}
        <TabsContent value="logs" className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-48">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Search by Lead ID, IP, error…" className="pl-9" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <Select value={filterInterface} onValueChange={setFilterInterface}>
              <SelectTrigger className="w-56"><SelectValue placeholder="All Interfaces" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Interfaces</SelectItem>
                {INTERFACES.map(i => <SelectItem key={i} value={i}>{i}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="w-36"><SelectValue placeholder="All Statuses" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                {Object.keys(STATUS_COLORS).map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filterDir} onValueChange={setFilterDir}>
              <SelectTrigger className="w-32"><SelectValue placeholder="Direction" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Both</SelectItem>
                <SelectItem value="Inbound">Inbound</SelectItem>
                <SelectItem value="Outbound">Outbound</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {isLoading ? (
            <div className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
          ) : filteredLogs.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-sm">No logs found</div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-muted/50 text-muted-foreground">
                    <th className="px-3 py-2 text-left font-semibold">Timestamp</th>
                    <th className="px-3 py-2 text-left font-semibold">Interface</th>
                    <th className="px-3 py-2 text-left font-semibold">Dir</th>
                    <th className="px-3 py-2 text-left font-semibold">Status</th>
                    <th className="px-3 py-2 text-left font-semibold">HD Lead ID</th>
                    <th className="px-3 py-2 text-left font-semibold">HTTP</th>
                    <th className="px-3 py-2 text-left font-semibold">Duration</th>
                    <th className="px-3 py-2 text-left font-semibold">Error</th>
                    <th className="px-3 py-2 text-left font-semibold"></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map(log => (
                    <tr key={log.id} className="border-t hover:bg-muted/20">
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                        {log.created_date ? format(new Date(log.created_date), 'MMM d, HH:mm:ss') : '—'}
                      </td>
                      <td className="px-3 py-2 font-mono text-[10px] text-slate-600 max-w-40 truncate">{log.interface_name}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded ${log.direction === 'Inbound' ? 'bg-blue-50 text-blue-600' : 'bg-purple-50 text-purple-600'}`}>
                          {log.direction === 'Inbound' ? <ArrowDown className="w-2.5 h-2.5" /> : <ArrowUp className="w-2.5 h-2.5" />}
                          {log.direction}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${STATUS_COLORS[log.processing_status] || 'bg-muted text-muted-foreground'}`}>
                          {log.processing_status}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-[10px]">{log.hd_lead_id || '—'}</td>
                      <td className="px-3 py-2">
                        {log.http_status ? (
                          <span className={`font-semibold ${log.http_status < 300 ? 'text-emerald-600' : 'text-red-600'}`}>{log.http_status}</span>
                        ) : '—'}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{log.duration_ms ? formatDuration(log.duration_ms) : '—'}</td>
                      <td className="px-3 py-2 max-w-36 truncate text-red-600 text-[10px]">{log.error_message || ''}</td>
                      <td className="px-3 py-2">
                        <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => setSelectedLog(log)}>
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        {/* INTERFACE STATUS TAB */}
        <TabsContent value="interfaces">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {byInterface.map(iface => (
              <Card key={iface.name} className="p-4 space-y-3">
                <div>
                  <p className="font-mono text-xs text-muted-foreground font-semibold">{iface.name}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {iface.name.includes('_IB') ? '↑ Outbound' : '↓ Inbound'}
                    {iface.name.includes('SFI') && iface.name.includes('_IB') ? ' — Stub (endpoint pending)' : ''}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-muted/50 rounded p-2">
                    <div className="text-lg font-bold">{iface.total}</div>
                    <div className="text-[10px] text-muted-foreground">Total</div>
                  </div>
                  <div className="bg-emerald-50 rounded p-2">
                    <div className="text-lg font-bold text-emerald-700">{iface.processed}</div>
                    <div className="text-[10px] text-emerald-600">Processed</div>
                  </div>
                  <div className="bg-red-50 rounded p-2">
                    <div className="text-lg font-bold text-red-600">{iface.failed}</div>
                    <div className="text-[10px] text-red-500">Failed</div>
                  </div>
                </div>
                {iface.lastActivity && (
                  <p className="text-[10px] text-muted-foreground">
                    Last: {format(new Date(iface.lastActivity), 'MMM d, yyyy HH:mm')}
                  </p>
                )}
                {iface.total === 0 && (
                  <p className="text-xs text-muted-foreground italic">No activity yet</p>
                )}
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* SURVEY QUESTIONS TAB */}
        <TabsContent value="survey">
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{surveyQuestions.length} question(s) synced from Home Depot</p>
            {surveyQuestions.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground text-sm">No survey questions synced yet</div>
            ) : surveyQuestions.map(q => (
              <Card key={q.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs bg-muted px-2 py-0.5 rounded">{q.hd_question_id}</span>
                    <span className="text-xs text-muted-foreground">{q.question_type}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded ${q.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
                      {q.is_active ? 'Active' : 'Inactive'}
                    </span>
                    {q.version > 1 && <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded">v{q.version}</span>}
                  </div>
                </div>
                <p className="text-sm font-medium">{q.question_text}</p>
                {q.answers?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {q.answers.map((a, i) => (
                      <span key={i} className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                        [{a.hd_answer_id}] {a.answer_text}
                      </span>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* CONFIG TAB */}
        <TabsContent value="config">
          <div className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-800">
              <strong>Endpoint Configuration:</strong> Add a record to HDIntegrationConfig for each interface. The outbound <code>MI_SFIOrderCreate_oa_IB</code> requires an endpoint URL and must be set to <code>is_active: true</code> before it will transmit orders.
            </div>
            {configs.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground text-sm">No configurations saved yet</div>
            ) : (
              <div className="grid gap-4">
                {configs.map(cfg => (
                  <Card key={cfg.id} className="p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="font-mono text-sm font-semibold">{cfg.interface_name}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{cfg.endpoint_url || 'No endpoint configured'}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-xs px-2 py-0.5 rounded font-medium ${cfg.environment === 'Production' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}>
                          {cfg.environment}
                        </span>
                        <span className={`text-xs px-2 py-0.5 rounded font-medium ${cfg.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
                          {cfg.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 flex gap-4 text-xs text-muted-foreground">
                      <span>Auth: {cfg.auth_type}</span>
                      <span>Retries: {cfg.max_retries}</span>
                      <span>Timeout: {cfg.timeout_seconds}s</span>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* Log Detail Dialog */}
      {selectedLog && (
        <Dialog open={!!selectedLog} onOpenChange={() => setSelectedLog(null)}>
          <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <span className={`text-xs font-semibold px-2 py-0.5 rounded ${STATUS_COLORS[selectedLog.processing_status] || 'bg-muted'}`}>
                  {selectedLog.processing_status}
                </span>
                <span className="font-mono text-sm">{selectedLog.interface_name}</span>
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                {[
                  ['Direction', selectedLog.direction],
                  ['HD Lead ID', selectedLog.hd_lead_id || '—'],
                  ['Internal Lead ID', selectedLog.internal_lead_id || '—'],
                  ['HTTP Status', selectedLog.http_status || '—'],
                  ['Source IP', selectedLog.source_ip || '—'],
                  ['Duration', selectedLog.duration_ms ? formatDuration(selectedLog.duration_ms) : '—'],
                  ['Retry Count', selectedLog.retry_count || 0],
                  ['Idempotency Key', selectedLog.idempotency_key || '—'],
                ].map(([label, value]) => (
                  <div key={label}>
                    <p className="text-muted-foreground font-medium">{label}</p>
                    <p className="font-mono break-all">{value}</p>
                  </div>
                ))}
              </div>
              {selectedLog.error_message && (
                <div>
                  <p className="text-muted-foreground font-medium mb-1">Error Message</p>
                  <div className="bg-red-50 border border-red-200 rounded p-2 text-red-700 font-mono text-[11px] whitespace-pre-wrap break-all">
                    {selectedLog.error_message}
                  </div>
                </div>
              )}
              {selectedLog.raw_xml && (
                <div>
                  <p className="text-muted-foreground font-medium mb-1">Raw XML Payload</p>
                  <pre className="bg-muted/50 rounded p-3 overflow-x-auto text-[10px] leading-relaxed max-h-60 whitespace-pre-wrap break-all">
                    {selectedLog.raw_xml}
                  </pre>
                </div>
              )}
              {selectedLog.parsed_json && (
                <div>
                  <p className="text-muted-foreground font-medium mb-1">Parsed JSON</p>
                  <pre className="bg-muted/50 rounded p-3 overflow-x-auto text-[10px] leading-relaxed max-h-48 whitespace-pre-wrap break-all">
                    {(() => { try { return JSON.stringify(JSON.parse(selectedLog.parsed_json), null, 2); } catch { return selectedLog.parsed_json; } })()}
                  </pre>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}