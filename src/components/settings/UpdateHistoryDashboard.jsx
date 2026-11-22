import React, { useState, useEffect, useMemo } from 'react';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, Users, CheckCircle2, XCircle, Calendar, Download } from 'lucide-react';

export default function UpdateHistoryDashboard() {
  const [logs, setLogs] = React.useState([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    loadLogs();
  }, []);

  const loadLogs = async () => {
    try {
      const allLogs = await base44.entities.SystemUpdateLog.list('-sent_at', 50);
      setLogs(allLogs);
    } catch (error) {
      console.error('Failed to load update logs:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleString('en-CA', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getSuccessRate = (success, failure) => {
    const total = success + failure;
    if (total === 0) return 0;
    return Math.round((success / total) * 100);
  };

  return (
    <div className="space-y-4">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-2xl font-bold text-foreground">{logs.length}</div>
          <div className="text-xs text-muted-foreground mt-1">Total Updates</div>
        </Card>
        <Card className="p-4">
          <div className="text-2xl font-bold text-foreground">
            {logs.reduce((sum, log) => sum + (log.recipient_count || 0), 0).toLocaleString()}
          </div>
          <div className="text-xs text-muted-foreground mt-1">Total Recipients</div>
        </Card>
        <Card className="p-4">
          <div className="text-2xl font-bold text-green-600">
            {logs.reduce((sum, log) => sum + (log.success_count || 0), 0).toLocaleString()}
          </div>
          <div className="text-xs text-muted-foreground mt-1">Successful Deliveries</div>
        </Card>
        <Card className="p-4">
          <div className="text-2xl font-bold text-red-600">
            {logs.reduce((sum, log) => sum + (log.failure_count || 0), 0).toLocaleString()}
          </div>
          <div className="text-xs text-muted-foreground mt-1">Failed Deliveries</div>
        </Card>
      </div>

      {/* History Table */}
      <Card className="overflow-hidden">
        <div className="p-4 border-b">
          <h3 className="text-sm font-semibold">Update History</h3>
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">
            No software updates have been sent yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Date</th>
                  <th className="px-4 py-3 text-left font-medium">Version</th>
                  <th className="px-4 py-3 text-left font-medium">Subject</th>
                  <th className="px-4 py-3 text-left font-medium">Audience</th>
                  <th className="px-4 py-3 text-left font-medium">Recipients</th>
                  <th className="px-4 py-3 text-left font-medium">Success Rate</th>
                  <th className="px-4 py-3 text-left font-medium">Sent By</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {logs.map((log) => {
                  const successRate = getSuccessRate(log.success_count, log.failure_count);
                  return (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Calendar className="w-3 h-3 text-muted-foreground" />
                          {formatDate(log.sent_at)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {log.version ? (
                          <Badge variant="outline">v{log.version}</Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 max-w-xs truncate" title={log.subject}>
                        {log.subject}
                      </td>
                      <td className="px-4 py-3">
                        <Badge className={
                          log.target_audience === 'all' ? 'bg-blue-100 text-blue-700' :
                          log.target_audience === 'roles' ? 'bg-purple-100 text-purple-700' :
                          'bg-slate-100 text-slate-700'
                        }>
                          {log.target_audience === 'all' ? 'All Users' :
                           log.target_audience === 'roles' ? `${log.target_roles?.length || 0} Role(s)` :
                           'Specific'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <Users className="w-3 h-3 text-muted-foreground" />
                          {log.recipient_count || 0}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden max-w-20">
                            <div
                              className={`h-full ${successRate >= 90 ? 'bg-green-500' : successRate >= 70 ? 'bg-yellow-500' : 'bg-red-500'}`}
                              style={{ width: `${successRate}%` }}
                            />
                          </div>
                          <span className="text-xs font-medium">{successRate}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs">
                          <div className="font-medium">{log.sent_by_name || 'Admin'}</div>
                          <div className="text-muted-foreground text-xs">{log.sent_by_email}</div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}