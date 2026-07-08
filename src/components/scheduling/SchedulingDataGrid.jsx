import React, { useState, useMemo } from 'react';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format } from 'date-fns';
import { toast } from 'sonner';
import {
  ChevronDown, ChevronRight, CheckCircle2, Clock, AlertTriangle,
  Wrench, User, MapPin, MessageSquare, Eye, HardHat, Package, ArrowUpDown, X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import StatusPill from '@/components/StatusPill';
import SchedulingReadinessBadge from '@/components/scheduling/SchedulingReadinessBadge';
import UnifiedScopeMaterialsView from '@/components/scheduling/UnifiedScopeMaterialsView';
import ScopePanel from '@/components/quote/ScopePanel';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import ActionItemsPanel from '@/components/scheduling/ActionItemsPanel';
import LeadProgressBar from '@/components/leads/LeadProgressBar';

function ExpandedScopePanel({ q, materialLineItems, onSendGeneralLabour, onQuoteUpdate }) {
  const queryClient = useQueryClient();
  const { data: services = [] } = useQuery({
    queryKey: ['scope-services', q.id],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: q.id }),
    staleTime: 30000,
  });

  return (
    <ScopePanel
      quote={q}
      services={services}
      buildGeneralLabourHtml={() => buildGeneralLabourScopeHtml(q, services, [])}
      onSendGeneralLabour={() => onSendGeneralLabour(q)}
      onQuoteUpdate={async (data) => {
        await base44.entities.Quote.update(q.id, data);
        queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      }}
      suggestedScheduleDate={(() => {
        const onlineItems = materialLineItems.filter(m => m.quote_id === q.id && m.source === 'Online' && m.eta);
        if (onlineItems.length === 0) return undefined;
        return onlineItems.map(m => m.eta).sort().pop();
      })()}
    />
  );
}

const URGENCY_ROW_CLASS = {
  CRITICAL: 'bg-red-50/40 border-l-4 border-l-red-400',
  Urgent:   'bg-orange-50/30 border-l-4 border-l-orange-400',
  Overdue:  'bg-amber-50/20 border-l-4 border-l-amber-400',
};

export default function SchedulingDataGrid({
  rows,
  paymentUrgencyByQuote,
  payment1VerifiedByQuote,
  materialEtaByQuote,
  materialLineItems,
  staleQuoteIds,
  canEditScopes,
  servicesByQuote,
  onCommentOpen,
  onDetailOpen,
  onSendGeneralLabour,
  contractors,
  quoteReports = [],
  materialOrders = [],
}) {
  // Fetch leads to get human-readable lead numbers
  const { data: leads = [] } = useQuery({
    queryKey: ['leads-for-scheduling-grid'],
    queryFn: () => base44.entities.Lead.list('-created_date', 500),
    staleTime: 60000,
  });

  // Create a map of lead ID to lead number (booking_id is the human-readable Lead #)
  const leadNumberMap = React.useMemo(() => {
    const map = {};
    leads.forEach(lead => {
      map[lead.id] = lead.booking_id || lead.id;
    });
    return map;
  }, [leads]);
  const [expandedId, setExpandedId] = useState(null);
  const [expandedScope, setExpandedScope] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [sortCol, setSortCol] = useState(null);
  const [sortDir, setSortDir] = useState('asc');
  const queryClient = useQueryClient();
  const now = new Date();

  const toggleSort = (col) => {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('asc'); }
  };

  const sorted = [...rows].sort((a, b) => {
    if (!sortCol) return 0;
    let av = a[sortCol] ?? '';
    let bv = b[sortCol] ?? '';
    if (sortCol === 'urgency') {
      const order = { CRITICAL: 0, Urgent: 1, Overdue: 2, '': 3 };
      av = order[paymentUrgencyByQuote[a.id]?.label ?? ''] ?? 3;
      bv = order[paymentUrgencyByQuote[b.id]?.label ?? ''] ?? 3;
      return sortDir === 'asc' ? av - bv : bv - av;
    }
    if (sortCol === 'updated_date') {
      av = new Date(av).getTime();
      bv = new Date(bv).getTime();
      return sortDir === 'asc' ? av - bv : bv - av;
    }
    return sortDir === 'asc'
      ? String(av).localeCompare(String(bv))
      : String(bv).localeCompare(String(av));
  });

  const toggleActioned = async (q, e) => {
    e.stopPropagation();
    setTogglingId(q.id);
    const newVal = !q.scheduling_notified;
    await base44.entities.Quote.update(q.id, { scheduling_notified: newVal });
    queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
    toast.success(newVal ? 'Marked as actioned' : 'Moved back to needs action');
    setTogglingId(null);
  };

  const SortTh = ({ col, label, className = '' }) => (
    <th
      className={`px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider cursor-pointer select-none hover:text-foreground whitespace-nowrap ${className}`}
      onClick={() => toggleSort(col)}
    >
      <span className="flex items-center gap-1">
        {label}
        <ArrowUpDown className={`w-3 h-3 ${sortCol === col ? 'text-primary' : 'opacity-30'}`} />
      </span>
    </th>
  );

  return (
    <div className="border rounded-xl overflow-hidden bg-card shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1200px] text-sm border-collapse">
          <thead className="bg-muted/50 border-b sticky top-0 z-10">
            <tr>
              <th className="w-8 px-3 py-2.5" />
              <SortTh col="quote_number" label="Quote / Job" />
              <SortTh col="customer_name" label="Customer" />
              <SortTh col="renovation_type" label="Type" />
              <SortTh col="sales_rep_name" label="Rep" />
              <SortTh col="region" label="Region" />
              <SortTh col="urgency" label="Priority" />
              <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
              <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Progress</th>
              <th className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Materials</th>
              <SortTh col="updated_date" label="Updated" className="hidden lg:table-cell" />
              <th className="px-3 py-2.5 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sorted.map((q) => {
              const isExpanded = expandedId === q.id;
              const urgency = paymentUrgencyByQuote[q.id];
              const p1Verified = payment1VerifiedByQuote[q.id];
              const p1Known = q.id in payment1VerifiedByQuote;
              const isStale = staleQuoteIds.has(q.id);
              const matEta = materialEtaByQuote[q.id];
              const hasOnlineMaterials = matEta && matEta.total > 0;
              const allEtaEntered = hasOnlineMaterials && matEta.withEta === matEta.total;
              const latestEta = allEtaEntered
                ? materialLineItems.filter(m => m.quote_id === q.id && m.source === 'Online' && m.eta).map(m => m.eta).sort().pop()
                : null;
              const hasScheduled = q.trade_start_dates && Object.values(q.trade_start_dates).some(v => v);
              const rowClass = urgency ? URGENCY_ROW_CLASS[urgency.label] || '' : isStale ? 'border-l-4 border-l-amber-300' : '';

              return (
                <React.Fragment key={q.id}>
                  {/* ── Main Row ── */}
                  <tr
                    className={`group cursor-pointer transition-colors hover:bg-muted/40 ${rowClass} ${isExpanded ? 'bg-muted/30' : ''}`}
                    onClick={() => setExpandedId(isExpanded ? null : q.id)}
                  >
                    {/* Expand chevron */}
                    <td className="px-3 py-3 text-muted-foreground">
                      {isExpanded
                        ? <ChevronDown className="w-4 h-4 text-primary" />
                        : <ChevronRight className="w-4 h-4 group-hover:text-foreground" />}
                    </td>

                    {/* Quote / Job # */}
                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-0.5 min-w-[120px]">
                        <span className="font-mono text-xs font-semibold text-primary">
                          {q.status === 'Sold' || q.status === 'Sold Paid in Full' ? 'Job' : 'Quote'} {q.quote_number || '—'}
                        </span>
                        {q.lead_id && (
                          <span className="text-xs text-muted-foreground break-all">
                            Lead #{leadNumberMap[q.lead_id]?.split('-')[0] || q.lead_id}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Customer */}
                    <td className="px-3 py-3">
                      <span className="font-medium text-foreground">{q.customer_name}</span>
                    </td>

                    {/* Renovation Type */}
                    <td className="px-3 py-3">
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Wrench className="w-3 h-3 shrink-0" />
                        {q.renovation_type || '—'}
                      </span>
                    </td>

                    {/* Rep */}
                    <td className="px-3 py-3">
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <User className="w-3 h-3 shrink-0" />
                        {q.sales_rep_name || '—'}
                      </span>
                    </td>

                    {/* Region */}
                    <td className="px-3 py-3">
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        {q.region || '—'}
                      </span>
                    </td>

                    {/* Priority / Urgency */}
                    <td className="px-3 py-3">
                      {urgency ? (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-medium ${urgency.color}`}>
                          {urgency.emoji} {urgency.label}
                        </span>
                      ) : isStale ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-medium">
                          <AlertTriangle className="w-3 h-3" />Stale
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground/50">—</span>
                      )}
                    </td>

                    {/* Status (P1 + Scheduled) */}
                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-1">
                        <StatusPill status={q.status} />
                        {p1Known && (
                          p1Verified
                            ? <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><CheckCircle2 className="w-3 h-3" />P1 ✓</span>
                            : <span className="inline-flex items-center gap-1 text-xs text-slate-400"><Clock className="w-3 h-3" />Awaiting P1</span>
                        )}
                        {hasScheduled && (
                          <span className="inline-flex items-center gap-1 text-xs text-teal-700"><CheckCircle2 className="w-3 h-3" />Scheduled</span>
                        )}
                      </div>
                    </td>

                    {/* Progress Bar */}
                    <td className="px-3 py-3">
                      <LeadProgressBar
                        lead={{ status: q.status === 'Sold' || q.status === 'Sold Paid in Full' ? 'Sold' : 'In Progress' }}
                        quote={q}
                        report={quoteReports.find(r => r.quote_id === q.id)}
                        materialOrder={materialOrders.find(mo => mo.quote_id === q.id)}
                      />
                    </td>

                    {/* Materials */}
                    <td className="px-3 py-3">
                      {hasOnlineMaterials ? (
                        allEtaEntered
                          ? <span className="inline-flex items-center gap-1 text-xs text-teal-700"><Package className="w-3 h-3" />Ready{latestEta ? ` · ${format(new Date(latestEta + 'T12:00:00'), 'MMM d')}` : ''}</span>
                          : <span className="inline-flex items-center gap-1 text-xs text-blue-600"><Package className="w-3 h-3" />{matEta.withEta}/{matEta.total} ETA</span>
                      ) : (
                        <span className="text-xs text-muted-foreground/50">—</span>
                      )}
                    </td>

                    {/* Updated */}
                    <td className="px-3 py-3 hidden lg:table-cell">
                      <span className="text-xs text-muted-foreground">
                        {q.updated_date ? format(new Date(q.updated_date), 'MMM d, yy') : '—'}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-3 py-3" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        <Button
                          size="sm"
                          variant={q.scheduling_notified ? 'outline' : 'default'}
                          className={`h-7 text-xs gap-1 group/btn ${q.scheduling_notified ? 'text-emerald-700 border-emerald-300 hover:bg-red-50 hover:text-red-700 hover:border-red-300' : 'bg-amber-500 hover:bg-amber-600 text-white border-0'}`}
                          disabled={togglingId === q.id}
                          onClick={(e) => toggleActioned(q, e)}
                          title={q.scheduling_notified ? 'Click to unaction' : 'Mark as actioned'}
                        >
                          {q.scheduling_notified
                            ? <><CheckCircle2 className="w-3 h-3 group-hover/btn:hidden" /><X className="w-3 h-3 hidden group-hover/btn:block" /><span className="group-hover/btn:hidden">Actioned</span><span className="hidden group-hover/btn:block">Unaction</span></>
                            : <><Clock className="w-3 h-3" />Action</>}
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0" title="Comments" onClick={() => onCommentOpen(q.id, q.quote_number)}>
                          <MessageSquare className="w-3.5 h-3.5" />
                        </Button>
                        <SchedulingReadinessBadge quote={q} onRefreshed={() => queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] })} />
                        {canEditScopes && (
                          <Button
                            size="sm"
                            variant={expandedScope === q.id ? 'secondary' : 'outline'}
                            className="h-7 px-2 gap-1 text-xs font-medium"
                            title="Scope Documents"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedId(q.id);
                              setExpandedScope(expandedScope === q.id ? null : q.id);
                            }}
                          >
                            <HardHat className="w-3.5 h-3.5" />
                            Scope
                          </Button>
                        )}
                        <Button size="sm" variant="outline" className="h-7 px-2 gap-1 text-xs font-medium" title="View Details" onClick={() => onDetailOpen(q)}>
                          <Eye className="w-3.5 h-3.5" />
                          Det
                        </Button>
                      </div>
                    </td>
                  </tr>

                  {/* ── Expanded Row (action items + scope summary only, no scope panel) ── */}
                  {isExpanded && (
                    <tr>
                      <td colSpan={11} className="bg-muted/20 border-t border-muted px-0 py-0">
                        <div className="px-6 py-4">
                          {/* Action Items */}
                          <div className="mb-4">
                            <ActionItemsPanel
                              quote={q}
                              p1Verified={payment1VerifiedByQuote[q.id]}
                              matEta={materialEtaByQuote[q.id]}
                              materialLineItems={materialLineItems}
                              onToggleActioned={() => toggleActioned(q, { stopPropagation: () => {} })}
                              toggling={togglingId === q.id}
                            />
                          </div>
                          {/* Scope summary + toggle button */}
                          <div className="flex items-center justify-between gap-4">
                            <UnifiedScopeMaterialsView quote={q} />
                            {canEditScopes && (
                              <Button
                                size="sm"
                                variant={expandedScope === q.id ? 'secondary' : 'outline'}
                                className="gap-1.5 h-8 text-xs shrink-0"
                                onClick={() => setExpandedScope(expandedScope === q.id ? null : q.id)}
                              >
                                <HardHat className="w-3.5 h-3.5" />
                                {expandedScope === q.id ? 'Close Scope Docs' : 'Scope Documents'}
                                {expandedScope === q.id ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                              </Button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>

        {rows.length === 0 && (
          <div className="py-16 text-center">
            <p className="text-muted-foreground font-medium">No projects found</p>
            <p className="text-sm text-muted-foreground mt-1">Try adjusting your filters.</p>
          </div>
        )}
      </div>

      {/* Scope panel renders OUTSIDE the scrollable table so it pushes content down without overlapping */}
      {canEditScopes && expandedScope && (() => {
        const q = sorted.find(r => r.id === expandedScope);
        if (!q) return null;
        return (
          <div className="border-t bg-muted/10 px-6 py-5">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-foreground">Scope Documents — {q.customer_name} ({q.quote_number})</p>
              <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={() => setExpandedScope(null)}>
                <X className="w-3.5 h-3.5" /> Close
              </Button>
            </div>
            <div className="border rounded-xl bg-card px-5 py-4">
              <ExpandedScopePanel
                q={q}
                materialLineItems={materialLineItems}
                onSendGeneralLabour={onSendGeneralLabour}
                onQuoteUpdate={async (data) => {
                  await base44.entities.Quote.update(q.id, data);
                  queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
                }}
              />
            </div>
          </div>
        );
      })()}

      {rows.length > 0 && (
        <div className="px-4 py-2.5 border-t bg-muted/30 text-xs text-muted-foreground">
          {rows.length} project{rows.length !== 1 ? 's' : ''} · Click a row to expand scope & materials
        </div>
      )}
    </div>
  );
}