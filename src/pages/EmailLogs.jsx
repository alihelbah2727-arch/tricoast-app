import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format } from 'date-fns';
import { CheckCircle2, XCircle, RefreshCw, Mail } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';

const TYPE_LABELS = { quote: 'Quote', contract: 'Contract', general: 'General' };
const TYPE_COLORS = {
  quote: 'bg-blue-50 text-blue-700',
  contract: 'bg-purple-50 text-purple-700',
  general: 'bg-slate-50 text-slate-700',
};

export default function EmailLogs() {
  const [expandedId, setExpandedId] = useState(null);
  const { user } = useAuth();

  const { data: logs = [], isLoading, refetch } = useQuery({
    queryKey: ['emailLogs', user?.email, user?.role],
    queryFn: () => {
      if (user?.role === 'admin') {
        return base44.entities.EmailLog.list('-created_date', 200);
      }
      return base44.entities.EmailLog.filter({ sent_by_email: user?.email }, '-created_date', 200);
    },
    enabled: !!user?.email,
  });

  const failed = logs.filter(l => l.status === 'failed').length;
  const success = logs.filter(l => l.status === 'success').length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Email Delivery Log</h1>
          <p className="text-sm text-muted-foreground mt-1">Track the status of every quote and contract email sent</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-2">
          <RefreshCw className="w-4 h-4" /> Refresh
        </Button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4 flex items-center gap-3">
          <Mail className="w-5 h-5 text-muted-foreground" />
          <div>
            <p className="text-xs text-muted-foreground">Total Sent</p>
            <p className="text-2xl font-bold">{logs.length}</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
          <div>
            <p className="text-xs text-muted-foreground">Delivered</p>
            <p className="text-2xl font-bold text-emerald-600">{success}</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <XCircle className="w-5 h-5 text-red-500" />
          <div>
            <p className="text-xs text-muted-foreground">Failed</p>
            <p className="text-2xl font-bold text-red-600">{failed}</p>
          </div>
        </Card>
      </div>

      {/* Table */}
      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : logs.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground text-sm">No emails logged yet.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-xs text-muted-foreground uppercase tracking-wide">
                <th className="text-left px-4 py-3">Status</th>
                <th className="text-left px-4 py-3">Type</th>
                <th className="text-left px-4 py-3">Subject</th>
                <th className="text-left px-4 py-3">Recipients</th>
                <th className="text-left px-4 py-3">Sent By</th>
                <th className="text-left px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {logs.map(log => (
                <React.Fragment key={log.id}>
                  <tr
                    className={`hover:bg-muted/20 cursor-pointer ${log.status === 'failed' ? 'bg-red-50/50' : ''}`}
                    onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                  >
                    <td className="px-4 py-3">
                      {log.status === 'success' ? (
                        <span className="flex items-center gap-1.5 text-emerald-600 font-medium">
                          <CheckCircle2 className="w-4 h-4" /> Delivered
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-red-600 font-medium">
                          <XCircle className="w-4 h-4" /> Failed
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${TYPE_COLORS[log.type] || TYPE_COLORS.general}`}>
                        {TYPE_LABELS[log.type] || log.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs truncate text-gray-700">{log.subject || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 max-w-xs truncate">{log.recipients || '—'}</td>
                    <td className="px-4 py-3 text-gray-500 text-xs">{log.sent_by_email || '—'}</td>
                    <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">
                      {log.created_date ? format(new Date(log.created_date), 'MMM d, yyyy h:mm a') : '—'}
                    </td>
                  </tr>
                  {expandedId === log.id && log.error_details && (
                    <tr className="bg-red-50">
                      <td colSpan={6} className="px-4 py-3">
                        <p className="text-xs font-semibold text-red-700 mb-1">Error Details:</p>
                        <pre className="text-xs text-red-600 whitespace-pre-wrap break-all bg-red-100 rounded p-2">{log.error_details}</pre>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}