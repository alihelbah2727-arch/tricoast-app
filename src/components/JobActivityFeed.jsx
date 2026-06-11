import React, { useMemo, useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { format, formatDistanceToNow, differenceInHours, differenceInDays, addHours } from 'date-fns';
import { Activity, ArrowRight, CheckCircle2, Clock, AlertTriangle, Package, FileText, Wrench, DollarSign, Bell, ExternalLink, ShoppingCart, CalendarDays, BellOff, Timer } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '@/components/ui/use-toast';

const SNOOZE_KEY = 'job_feed_snoozed';

function getSnoozed() {
  try {
    const raw = localStorage.getItem(SNOOZE_KEY);
    if (!raw) return {};
    const data = JSON.parse(raw);
    const now = Date.now();
    // Clean expired snoozes
    const cleaned = Object.fromEntries(Object.entries(data).filter(([, exp]) => exp > now));
    if (Object.keys(cleaned).length !== Object.keys(data).length) {
      localStorage.setItem(SNOOZE_KEY, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch { return {}; }
}

function snoozeItem(id, hours = 24) {
  const data = getSnoozed();
  data[id] = addHours(new Date(), hours).getTime();
  localStorage.setItem(SNOOZE_KEY, JSON.stringify(data));
}

// SLA windows per action type (hours before item is "overdue")
const ACTION_SLA_HOURS = {
  remind_rep:          24,
  open_quote:          48,
  create_po:           72,
  go_scheduling:       48,
  go_payment_summary:  72,
  go_reporting:        24,
};

function getUrgency(item) {
  const sla = ACTION_SLA_HOURS[item.actionType] || 48;
  const refDate = item.quote?.updated_date || item.quote?.created_date;
  if (!refDate) return { level: 'normal', hoursOverdue: 0, label: null };
  const hrs = differenceInHours(new Date(), new Date(refDate));
  const overdue = hrs - sla;
  if (overdue >= 48) return { level: 'critical', hoursOverdue: overdue, label: `${Math.floor(overdue / 24)}d overdue` };
  if (overdue >= 0)  return { level: 'overdue',  hoursOverdue: overdue, label: `Overdue` };
  const remaining = sla - hrs;
  if (remaining <= 12) return { level: 'urgent', hoursOverdue: 0, label: `Due in ${remaining}h` };
  if (remaining <= 24) return { level: 'soon',   hoursOverdue: 0, label: `Due in ~${Math.round(remaining)}h` };
  return { level: 'normal', hoursOverdue: 0, label: null };
}

const URGENCY_STYLES = {
  critical: { row: 'bg-red-50 border-l-2 border-l-red-500', badge: 'bg-red-100 text-red-700 font-semibold', dot: 'bg-red-500 animate-pulse' },
  overdue:  { row: 'bg-orange-50 border-l-2 border-l-orange-400', badge: 'bg-orange-100 text-orange-700', dot: 'bg-orange-400' },
  urgent:   { row: 'bg-amber-50 border-l-2 border-l-amber-400', badge: 'bg-amber-100 text-amber-700', dot: 'bg-amber-400' },
  soon:     { row: '', badge: 'bg-yellow-100 text-yellow-700', dot: 'bg-yellow-400' },
  normal:   { row: '', badge: 'bg-slate-100 text-slate-500', dot: 'bg-slate-300' },
};

const STAGE_CONFIG = {
  'New':             { label: 'New Quote',         color: 'bg-blue-100 text-blue-700',     icon: FileText },
  'Pending':         { label: 'Pending Review',    color: 'bg-amber-100 text-amber-700',   icon: Clock },
  'Sent':            { label: 'Sent to Customer',  color: 'bg-purple-100 text-purple-700', icon: FileText },
  'Sold':            { label: 'Sold — In Progress',color: 'bg-emerald-100 text-emerald-700', icon: Wrench },
  'Sold Paid in Full': { label: 'Sold & Paid',    color: 'bg-green-100 text-green-700',   icon: CheckCircle2 },
  'Merged':          { label: 'Merged',            color: 'bg-slate-100 text-slate-600',   icon: FileText },
};

const ACTION_CONFIG = {
  quote_created:        { label: 'Quote Created',       color: 'bg-blue-100 text-blue-700' },
  quote_updated:        { label: 'Quote Updated',       color: 'bg-slate-100 text-slate-700' },
  status_changed:       { label: 'Status Changed',      color: 'bg-purple-100 text-purple-700' },
  materials_updated:    { label: 'Materials Updated',   color: 'bg-amber-100 text-amber-700' },
  services_updated:     { label: 'Services Updated',    color: 'bg-cyan-100 text-cyan-700' },
  custom_item_pending:  { label: 'Custom Item Pending', color: 'bg-orange-100 text-orange-700' },
  custom_item_approved: { label: 'Custom Item Approved',color: 'bg-emerald-100 text-emerald-700' },
  custom_item_rejected: { label: 'Item Rejected',       color: 'bg-red-100 text-red-700' },
  materials_complete:   { label: 'Materials Complete',  color: 'bg-green-100 text-green-700' },
};

// Role → which statuses are most relevant to that role
const ROLE_STATUS_FOCUS = {
  admin:         null, // all
  sales_manager: null,
  finance:       ['Sold', 'Sold Paid in Full'],
  scheduling:    ['Sold'],
  po_orderer:    ['Sold', 'Sold Paid in Full'],
  user:          null, // own quotes only (handled by query)
};

export default function JobActivityFeed({ limit = 10, showQuoteStages = true, showActivityLog = true }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const role = user?.role;
  const isSalesRep = role === 'user';
  const [loadingAction, setLoadingAction] = useState(null);
  const [snoozed, setSnoozed] = useState(() => getSnoozed());

  const handleSnooze = useCallback((item, e) => {
    e.stopPropagation();
    snoozeItem(item.id, 24);
    setSnoozed(getSnoozed());
    toast({ title: 'Snoozed for 24 hours', description: `"${item.quote.customer_name}" will reappear tomorrow.` });
  }, [toast]);

  const { data: allUsers = [] } = useQuery({
    queryKey: ['job-feed-users'],
    queryFn: () => base44.entities.User.list(),
    staleTime: 300000,
  });

  // Build role → names map for accountability labels
  const usersByRole = useMemo(() => {
    const map = {};
    allUsers.forEach(u => {
      if (!map[u.role]) map[u.role] = [];
      map[u.role].push(u.full_name || u.email);
    });
    return map;
  }, [allUsers]);

  const nameList = (roles) => {
    const names = roles.flatMap(r => usersByRole[r] || []);
    if (names.length === 0) return null;
    if (names.length <= 2) return names.join(' & ');
    return names.slice(0, 2).join(', ') + ` +${names.length - 2}`;
  };

  const { data: quotes = [] } = useQuery({
    queryKey: ['job-feed-quotes', user?.email],
    queryFn: () => isSalesRep
      ? base44.entities.Quote.filter({ sales_rep_email: user.email, status: 'Sold' }, '-updated_date', 50)
      : base44.entities.Quote.filter({ status: 'Sold' }, '-updated_date', 100),
    enabled: !!user,
    staleTime: 60000,
  });

  const { data: logs = [] } = useQuery({
    queryKey: ['job-feed-logs'],
    queryFn: () => base44.entities.QuoteActivityLog.list('-created_date', 30),
    refetchInterval: 60000,
  });

  const handleQuickAction = async (item, e) => {
    e.stopPropagation();
    const { actionType, quote } = item;
    setLoadingAction(item.id);
    try {
      if (actionType === 'remind_rep') {
        await base44.functions.invoke('notifyNewLeadOrSoldQuote', { quote_id: quote.id, type: 'remind_rep' });
        toast({ title: 'Reminder sent', description: `Notified ${quote.sales_rep_name || 'the rep'} to sign.` });
      } else if (actionType === 'go_payment_summary') {
        navigate('/payment-summary');
      } else if (actionType === 'go_reporting') {
        navigate('/reporting');
      } else if (actionType === 'create_po') {
        navigate('/purchasing-vendors');
      } else if (actionType === 'open_quote') {
        navigate(`/quote-preview/${quote.id}`);
      } else if (actionType === 'go_scheduling') {
        navigate('/scheduling');
      }
    } catch {
      toast({ title: 'Action failed', variant: 'destructive' });
    }
    setLoadingAction(null);
  };

  const focusedStatuses = null;
  const filteredQuotes = useMemo(() => quotes.slice(0, limit), [quotes, limit]);

  // Action items per role
  const actionItems = useMemo(() => {
    const items = [];
    const now = new Date();

    quotes.forEach(q => {
      // Awaiting rep signature — show the rep's name
      if (q.customer_signature && !q.rep_signature && !q.signed_contract_url && (role === 'admin' || role === 'sales_manager' || isSalesRep)) {
        const repName = q.sales_rep_name || q.sales_rep_email || 'Sales Rep';
        items.push({ id: `sig-${q.id}`, type: 'warning', quote: q, message: `${repName} — awaiting rep signature`, icon: FileText, actionType: 'remind_rep', actionLabel: 'Remind Rep', actionIcon: Bell });
      }
      // Sent but no response in 48h — show the rep's name
      if (q.status === 'Sent' && q.updated_date) {
        const hrs = (now - new Date(q.updated_date)) / 3600000;
        if (hrs > 48 && (role === 'admin' || isSalesRep || role === 'sales_manager')) {
          const repName = q.sales_rep_name || q.sales_rep_email || 'Sales Rep';
          items.push({ id: `cold-${q.id}`, type: 'alert', quote: q, message: `${repName} — sent ${Math.floor(hrs / 24)}d ago, no response`, icon: AlertTriangle, actionType: 'open_quote', actionLabel: 'View Quote', actionIcon: ExternalLink });
        }
      }
      // Sold — materials need ordering (PO orderer)
      if (q.status === 'Sold' && (role === 'admin' || role === 'po_orderer')) {
        const responsible = nameList(['po_orderer']);
        const label = responsible ? `${responsible} — materials may need ordering` : 'Materials may need ordering';
        items.push({ id: `mat-${q.id}`, type: 'info', quote: q, message: label, icon: Package, actionType: 'create_po', actionLabel: 'Create PO', actionIcon: ShoppingCart });
      }
      // Sold — needs scheduling
      if (q.status === 'Sold' && !q.scheduling_notified && (role === 'admin' || role === 'scheduling')) {
        const responsible = nameList(['scheduling']);
        const label = responsible ? `${responsible} — needs trade scheduling` : 'Needs trade scheduling';
        items.push({ id: `sched-${q.id}`, type: 'info', quote: q, message: label, icon: CalendarDays, actionType: 'go_scheduling', actionLabel: 'Schedule', actionIcon: CalendarDays });
      }
      // Finance: Sold but payment 1 not verified
      if (q.status === 'Sold' && (role === 'admin' || role === 'finance')) {
        const responsible = nameList(['finance']);
        const label = responsible ? `${responsible} — verify payment 1` : 'Finance — verify payment 1';
        items.push({ id: `pay-${q.id}`, type: 'warning', quote: q, message: label, icon: DollarSign, actionType: 'go_payment_summary', actionLabel: 'Payment Summary', actionIcon: ExternalLink });
      }
      // Finance: documentation flagged
      if (q.documentation_status === 'flagged' && (role === 'admin' || role === 'finance')) {
        const responsible = nameList(['finance']);
        const label = responsible ? `${responsible} — documentation flagged, commission blocked` : 'Documentation flagged — commission blocked';
        items.push({ id: `doc-${q.id}`, type: 'alert', quote: q, message: label, icon: AlertTriangle, actionType: 'go_reporting', actionLabel: 'View Report', actionIcon: ExternalLink });
      }
    });

    // Filter out snoozed items
    return items.filter(i => !snoozed[i.id]).slice(0, 8);
  }, [quotes, role, isSalesRep, snoozed]);

  return (
    <div className="space-y-6">
      {/* Action Items */}
      {actionItems.length > 0 && (
        <Card className="overflow-hidden border-l-4 border-l-amber-400">
          <div className="px-5 py-3 border-b bg-amber-50 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-amber-800">Action Items ({actionItems.length})</h3>
            {Object.keys(snoozed).length > 0 && (
              <span className="ml-auto text-xs text-amber-600 flex items-center gap-1">
                <BellOff className="w-3 h-3" />
                {Object.keys(snoozed).length} snoozed
              </span>
            )}
          </div>
          <div className="divide-y">
            {actionItems.map(item => {
              const Icon = item.icon;
              const stage = STAGE_CONFIG[item.quote.status] || {};
              const urgency = getUrgency(item);
              const uStyle = URGENCY_STYLES[urgency.level];
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between px-5 py-3 hover:bg-muted/20 cursor-pointer transition-colors ${uStyle.row}`}
                  onClick={() => navigate(`/quote/${item.quote.id}`)}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`p-1.5 rounded-lg shrink-0 ${item.type === 'alert' ? 'bg-red-100' : item.type === 'warning' ? 'bg-amber-100' : 'bg-blue-100'}`}>
                      <Icon className={`w-3.5 h-3.5 ${item.type === 'alert' ? 'text-red-600' : item.type === 'warning' ? 'text-amber-600' : 'text-blue-600'}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium truncate">{item.quote.customer_name}</p>
                        {urgency.label && (
                          <span className={`text-xs px-1.5 py-0.5 rounded-full flex items-center gap-1 ${uStyle.badge}`}>
                            <span className={`w-1.5 h-1.5 rounded-full inline-block ${uStyle.dot}`} />
                            {urgency.label}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">{item.message}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 ml-3">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full hidden sm:inline ${stage.color || 'bg-slate-100 text-slate-600'}`}>
                      {item.quote.status}
                    </span>
                    {item.actionType && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1 shrink-0"
                        disabled={loadingAction === item.id}
                        onClick={(e) => handleQuickAction(item, e)}
                      >
                        <item.actionIcon className="w-3 h-3" />
                        {item.actionLabel}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 w-7 p-0 text-muted-foreground hover:text-amber-600 shrink-0"
                      title="Snooze for 24 hours"
                      onClick={(e) => handleSnooze(item, e)}
                    >
                      <BellOff className="w-3.5 h-3.5" />
                    </Button>
                    <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Job Stage Tracker */}
      {showQuoteStages && filteredQuotes.length > 0 && (
        <Card className="overflow-hidden">
          <div className="px-5 py-3 border-b flex items-center gap-2">
            <Wrench className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-semibold">
              {focusedStatuses ? `Active Jobs (${focusedStatuses.join(', ')})` : 'Recent Jobs & Stages'}
            </h3>
          </div>
          <div className="divide-y max-h-72 overflow-y-auto">
            {filteredQuotes.map(q => {
              const stage = STAGE_CONFIG[q.status] || { label: q.status, color: 'bg-slate-100 text-slate-600', icon: FileText };
              const StageIcon = stage.icon;
              return (
                <div
                  key={q.id}
                  className="flex items-center justify-between px-5 py-3 hover:bg-muted/20 cursor-pointer"
                  onClick={() => navigate(`/quote/${q.id}`)}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`p-1.5 rounded-lg shrink-0 ${stage.color}`}>
                      <StageIcon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{q.customer_name}</p>
                      <p className="text-xs text-muted-foreground font-mono">{q.quote_number} · {q.renovation_type || '—'}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end shrink-0 ml-3 gap-1">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${stage.color}`}>
                      {stage.label}
                    </span>
                    {q.updated_date && (
                      <span className="text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(q.updated_date), { addSuffix: true })}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Recent Activity Log */}
      {showActivityLog && (
        <Card className="overflow-hidden">
          <div className="px-5 py-3 border-b flex items-center gap-2">
            <Activity className="w-4 h-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Recent Activity</h3>
          </div>
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No activity recorded yet.</p>
          ) : (
            <div className="divide-y max-h-72 overflow-y-auto">
              {logs.map(log => {
                const config = ACTION_CONFIG[log.action] || { label: log.action, color: 'bg-slate-100 text-slate-700' };
                return (
                  <div key={log.id} className="flex items-start gap-3 px-5 py-3">
                    <span className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded-full mt-0.5 ${config.color}`}>
                      {config.label}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-foreground truncate">{log.description}</p>
                      {log.quote_number && (
                        <p className="text-xs text-muted-foreground mt-0.5">Quote #{log.quote_number}</p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xs text-muted-foreground">{log.actor_name || log.actor_email || ''}</p>
                      <p className="text-xs text-muted-foreground">
                        {log.created_date ? format(new Date(log.created_date), 'MMM d, h:mm a') : ''}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}