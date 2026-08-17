import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { History, Search, Plus, Pencil, Trash2, ChevronDown, ChevronRight } from 'lucide-react';
import { format } from 'date-fns';

const ACTION_STYLES = {
  created: { icon: Plus, classes: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  updated: { icon: Pencil, classes: 'bg-blue-50 text-blue-700 border-blue-200' },
  deleted: { icon: Trash2, classes: 'bg-red-50 text-red-700 border-red-200' },
};

export default function ServiceCatalogAuditTrail() {
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(null);

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['serviceCatalogAuditLog'],
    queryFn: () => base44.entities.ServiceCatalogAuditLog.list('-created_date', 200),
    staleTime: 0,
  });

  const filtered = logs.filter(l => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      (l.line_item || '').toLowerCase().includes(q) ||
      (l.region || '').toLowerCase().includes(q) ||
      (l.renovation_type || '').toLowerCase().includes(q) ||
      (l.user_email || '').toLowerCase().includes(q) ||
      (l.user_name || '').toLowerCase().includes(q) ||
      (l.action || '').toLowerCase().includes(q)
    );
  });

  const renderChanges = (log) => {
    if (!log.changes) return null;
    try {
      const changes = JSON.parse(log.changes);
      return (
        <div className="mt-2 space-y-1">
          {Object.entries(changes).map(([field, { from, to }]) => (
            <div key={field} className="text-xs flex gap-2 items-start">
              <span className="font-semibold text-muted-foreground w-28 shrink-0">{field}:</span>
              <span className="text-red-600 line-through mr-1">{String(from ?? '—')}</span>
              <span className="text-emerald-600">→ {String(to ?? '—')}</span>
            </div>
          ))}
        </div>
      );
    } catch {
      return null;
    }
  };

  return (
    <div className="mt-6">
      <div className="flex items-center gap-2 mb-3">
        <History className="w-4 h-4 text-primary" />
        <h3 className="text-sm font-semibold">Audit Trail</h3>
        <span className="text-xs text-muted-foreground">({filtered.length} entries)</span>
      </div>

      <div className="relative mb-3">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search by line item, region, user..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9 h-9 text-sm"
        />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8">
          <div className="w-5 h-5 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">No audit entries found.</p>
      ) : (
        <div className="border rounded-lg overflow-hidden divide-y text-sm">
          {filtered.map(log => {
            const style = ACTION_STYLES[log.action] || ACTION_STYLES.updated;
            const Icon = style.icon;
            const isOpen = expanded === log.id;
            return (
              <div key={log.id} className="bg-card">
                <button
                  className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-muted/30 transition-colors text-left"
                  onClick={() => setExpanded(isOpen ? null : log.id)}
                >
                  <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border shrink-0 ${style.classes}`}>
                    <Icon className="w-3 h-3" />
                    {log.action}
                  </span>
                  <div className="flex-1 min-w-0 pr-2">
                    <span className="font-medium break-words line-clamp-2">{log.line_item}</span>
                    <div className="text-muted-foreground text-xs">
                      {log.region && <span>· {log.region}</span>}
                      {log.renovation_type && <span className="ml-1">· {log.renovation_type}</span>}
                    </div>
                  </div>
                  <div className="text-xs text-muted-foreground shrink-0 text-right whitespace-nowrap">
                    <div className="truncate max-w-[140px]">{log.user_name || log.user_email}</div>
                    <div>{log.created_date ? format(new Date(log.created_date), 'MMM d, yy h:mm a') : ''}</div>
                  </div>
                  {isOpen ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
                </button>
                {isOpen && (
                  <div className="px-4 pb-3 bg-muted/20 border-t">
                    {log.action === 'updated' && renderChanges(log)}
                    {log.action === 'deleted' && log.snapshot && (
                      <div className="mt-2 text-xs text-muted-foreground">
                        <span className="font-semibold">Deleted record:</span>
                        <pre className="mt-1 text-xs bg-muted rounded p-2 overflow-x-auto whitespace-pre-wrap">
                          {JSON.stringify(JSON.parse(log.snapshot), null, 2)}
                        </pre>
                      </div>
                    )}
                    {log.action === 'created' && (
                      <p className="mt-2 text-xs text-muted-foreground">New service item added to catalog.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}