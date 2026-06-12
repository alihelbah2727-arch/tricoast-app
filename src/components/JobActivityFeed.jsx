import React, { useMemo, useState, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { format, formatDistanceToNow, differenceInHours, addHours } from 'date-fns';
import {
  Activity, ArrowRight, CheckCircle2, Clock, AlertTriangle, Package, FileText,
  Wrench, DollarSign, Bell, ExternalLink, ShoppingCart, CalendarDays,
  BellOff, Pin, PinOff, X, CheckSquare, Eye
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '@/components/ui/use-toast';
import AssigneePopover from '@/components/feed/AssigneePopover';
import PinActionDialog from '@/components/feed/PinActionDialog';
import ActivitySummaryCard from '@/components/feed/ActivitySummaryCard';

// ─── Snooze / dismiss helpers (localStorage) ────────────────────────────────

const SNOOZE_KEY = 'job_feed_snoozed';
const DISMISS_KEY = 'job_feed_dismissed';

function getStorage(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const data = JSON.parse(raw);
    const now = Date.now();
    const cleaned = Object.fromEntries(Object.entries(data).filter(([, exp]) => exp > now));
    if (Object.keys(cleaned).length !== Object.keys(data).length) {
      localStorage.setItem(key, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch { return {}; }
}

function setStorage(key, id, expiryMs) {
  const data = getStorage(key);
  data[id] = expiryMs;
  localStorage.setItem(key, JSON.stringify(data));
}

function snoozeItem(id, hours = 24) {
  setStorage(SNOOZE_KEY, id, addHours(new Date(), hours).getTime());
}

function dismissItem(id) {
  // Dismiss for 30 days
  setStorage(DISMISS_KEY, id, addHours(new Date(), 30 * 24).getTime());
}

// ─── SLA / Urgency ──────────────────────────────────────────────────────────

const ACTION_SLA_HOURS = {
  remind_rep:         24,
  open_quote:         48,
  create_po:          72,
  go_scheduling:      48,
  go_payment_summary: 72,
  go_reporting:       24,
};

function getUrgency(item) {
  const sla = ACTION_SLA_HOURS[item.actionType] || 48;
  const refDate = item.quote?.updated_date || item.quote?.created_date;
  if (!refDate) return { level: 'normal', label: null };
  const hrs = differenceInHours(new Date(), new Date(refDate));
  const overdue = hrs - sla;
  if (overdue >= 48) return { level: 'critical', label: `${Math.floor(overdue / 24)}d overdue` };
  if (overdue >= 0)  return { level: 'overdue',  label: 'Overdue' };
  const remaining = sla - hrs;
  if (remaining <= 12) return { level: 'urgent', label: `Due in ${remaining}h` };
  if (remaining <= 24) return { level: 'soon',   label: `Due in ~${Math.round(remaining)}h` };
  return { level: 'normal', label: null };
}

const URGENCY_STYLES = {
  critical: { row: 'bg-red-50 border-l-2 border-l-red-500',    badge: 'bg-red-100 text-red-700 font-semibold', dot: 'bg-red-500 animate-pulse' },
  overdue:  { row: 'bg-orange-50 border-l-2 border-l-orange-400', badge: 'bg-orange-100 text-orange-700', dot: 'bg-orange-400' },
  urgent:   { row: 'bg-amber-50 border-l-2 border-l-amber-400',  badge: 'bg-amber-100 text-amber-700',  dot: 'bg-amber-400' },
  soon:     { row: '',                                            badge: 'bg-yellow-100 text-yellow-700', dot: 'bg-yellow-400' },
  normal:   { row: '',                                            badge: 'bg-slate-100 text-slate-500',   dot: 'bg-slate-300' },
};

// ─── Stage / Action config ───────────────────────────────────────────────────

const STAGE_CONFIG = {
  'New':               { label: 'New Quote',          color: 'bg-blue-100 text-blue-700',     icon: FileText },
  'Pending':           { label: 'Pending Review',     color: 'bg-amber-100 text-amber-700',   icon: Clock },
  'Sent':              { label: 'Sent to Customer',   color: 'bg-purple-100 text-purple-700', icon: FileText },
  'Sold':              { label: 'Sold — In Progress', color: 'bg-emerald-100 text-emerald-700', icon: Wrench },
  'Sold Paid in Full': { label: 'Sold & Paid',        color: 'bg-green-100 text-green-700',   icon: CheckCircle2 },
  'Merged':            { label: 'Merged',             color: 'bg-slate-100 text-slate-600',   icon: FileText },
  'Lead':              { label: 'Lead',               color: 'bg-indigo-100 text-indigo-700', icon: Bell },
};

const ACTION_CONFIG = {
  quote_created:        { label: 'Quote Created',        color: 'bg-blue-100 text-blue-700' },
  quote_updated:        { label: 'Quote Updated',        color: 'bg-slate-100 text-slate-700' },
  status_changed:       { label: 'Status Changed',       color: 'bg-purple-100 text-purple-700' },
  materials_updated:    { label: 'Materials Updated',    color: 'bg-amber-100 text-amber-700' },
  services_updated:     { label: 'Services Updated',     color: 'bg-cyan-100 text-cyan-700' },
  custom_item_pending:  { label: 'Custom Item Pending',  color: 'bg-orange-100 text-orange-700' },
  custom_item_approved: { label: 'Custom Item Approved', color: 'bg-emerald-100 text-emerald-700' },
  custom_item_rejected: { label: 'Item Rejected',        color: 'bg-red-100 text-red-700' },
  materials_complete:   { label: 'Materials Complete',   color: 'bg-green-100 text-green-700' },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Parse "Name — some message" into { name, rest }
function parseAssigneeFromMessage(message) {
  if (!message) return { name: null, rest: message };
  const dashIdx = message.indexOf(' — ');
  if (dashIdx === -1) return { name: null, rest: message };
  return { name: message.slice(0, dashIdx), rest: message.slice(dashIdx + 3) };
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function JobActivityFeed({ limit = 10, showQuoteStages = true, showActivityLog = true }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const role = user?.role;
  const isSalesRep = role === 'user';
  const canPin = role === 'admin' || role === 'sales_manager';

  const [loadingAction, setLoadingAction] = useState(null);
  const [snoozed, setSnoozed]   = useState(() => getStorage(SNOOZE_KEY));
  const [dismissed, setDismissed] = useState(() => getStorage(DISMISS_KEY));

  // Bulk select
  const [bulkMode, setBulkMode]   = useState(false);
  const [selected, setSelected]   = useState(new Set());

  // Pin dialog
  const [pinDialogOpen, setPinDialogOpen] = useState(false);
  const [pinTarget, setPinTarget]         = useState(null);

  // Collapsible sections
  const [expandedSections, setExpandedSections] = useState({
    activityLog: false,
  });

  // ── Snooze / dismiss handlers ──
  const handleSnooze = useCallback((item, e) => {
    e.stopPropagation();
    snoozeItem(item.id, 24);
    setSnoozed(getStorage(SNOOZE_KEY));
    toast({ title: 'Snoozed 24h', description: `"${item.quote.customer_name}" returns tomorrow.` });
  }, [toast]);

  const handleDismiss = useCallback((item, e) => {
    e.stopPropagation();
    dismissItem(item.id);
    setDismissed(getStorage(DISMISS_KEY));
    toast({ title: 'Dismissed', description: `"${item.quote.customer_name}" hidden for 30 days.` });
  }, [toast]);

  // ── Bulk handlers ──
  const toggleSelect = (id) => setSelected(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const bulkSnooze = () => {
    selected.forEach(id => snoozeItem(id, 24));
    setSnoozed(getStorage(SNOOZE_KEY));
    toast({ title: `Snoozed ${selected.size} item(s) for 24h` });
    setSelected(new Set());
    setBulkMode(false);
  };

  const bulkDismiss = () => {
    selected.forEach(id => dismissItem(id));
    setDismissed(getStorage(DISMISS_KEY));
    toast({ title: `Dismissed ${selected.size} item(s) for 30 days` });
    setSelected(new Set());
    setBulkMode(false);
  };

  // ── Pins query (must be before handlePin callback) ──
  const { data: pins = [] } = useQuery({
    queryKey: ['action-pins'],
    queryFn: () => base44.entities.ActionPin.filter({ is_active: true }),
    staleTime: 30000,
  });

  // ── Pin handlers ──
  const openPinDialog = useCallback((item, e) => {
    e.stopPropagation();
    setPinTarget(item);
    setPinDialogOpen(true);
  }, []);

  const handlePin = useCallback(async (item, targetRoles) => {
    const existing = pins.find(p => p.item_id === item.id && p.is_active);
    if (existing) {
      await base44.entities.ActionPin.update(existing.id, { is_active: false });
    } else {
      await base44.entities.ActionPin.create({
        item_id: item.id,
        quote_id: item.quote.id,
        quote_customer_name: item.quote.customer_name,
        message: item.message,
        target_roles: targetRoles,
        pinned_by_name: user?.full_name || user?.email,
        pinned_by_email: user?.email,
        is_active: true,
      });
    }
    queryClient.invalidateQueries({ queryKey: ['action-pins'] });
    toast({ title: 'Pinned!', description: `Action item pinned for selected roles.` });
  }, [pins, user, queryClient, toast]);

  const handleUnpin = useCallback(async (pinId, e) => {
    e.stopPropagation();
    await base44.entities.ActionPin.update(pinId, { is_active: false });
    queryClient.invalidateQueries({ queryKey: ['action-pins'] });
    toast({ title: 'Unpinned' });
  }, [queryClient, toast]);

  // ── Data queries ──
  const { data: allUsers = [] } = useQuery({
    queryKey: ['job-feed-users'],
    queryFn: () => base44.entities.User.list(),
    staleTime: 300000,
  });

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

  const { data: soldQuotes = [] } = useQuery({
    queryKey: ['job-feed-quotes-sold', user?.email],
    queryFn: () => isSalesRep
      ? base44.entities.Quote.filter({ sales_rep_email: user.email, status: 'Sold' }, '-updated_date', 50)
      : base44.entities.Quote.filter({ status: 'Sold' }, '-updated_date', 100),
    enabled: !!user,
    staleTime: 60000,
  });

  // Sales reps also need their Sent/Pending quotes for cold-quote action items
  const { data: repOtherQuotes = [] } = useQuery({
    queryKey: ['job-feed-quotes-other', user?.email],
    queryFn: () => base44.entities.Quote.filter({ sales_rep_email: user.email }, '-updated_date', 100),
    enabled: !!user && isSalesRep,
    staleTime: 60000,
  });

  const quotes = useMemo(() => {
    if (isSalesRep) {
      // Merge sold + other quotes, deduplicated by id
      const map = {};
      [...soldQuotes, ...repOtherQuotes].forEach(q => { map[q.id] = q; });
      return Object.values(map);
    }
    return soldQuotes;
  }, [isSalesRep, soldQuotes, repOtherQuotes]);

  const { data: leads = [] } = useQuery({
    queryKey: ['job-feed-leads', user?.email],
    queryFn: () => isSalesRep
      ? base44.entities.Lead.filter({ assigned_to_email: user.email }, '-updated_date', 100)
      : base44.entities.Lead.list('-updated_date', 200),
    enabled: !!user,
    staleTime: 60000,
  });

  const { data: logs = [] } = useQuery({
    queryKey: ['job-feed-logs'],
    queryFn: () => base44.entities.QuoteActivityLog.list('-created_date', 30),
    refetchInterval: 60000,
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['job-feed-material-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
    staleTime: 60000,
  });

  // ── Quick action handler ──
  const handleQuickAction = async (item, e) => {
    e.stopPropagation();
    const { actionType, quote, poId } = item;
    setLoadingAction(item.id);
    try {
      if (actionType === 'remind_rep') {
        await base44.functions.invoke('notifyNewLeadOrSoldQuote', { quote_id: quote.id, type: 'remind_rep' });
        toast({ title: 'Reminder sent', description: `Notified ${quote.sales_rep_name || 'the rep'} to sign.` });
      } else if (actionType === 'go_payment_summary') {
        navigate('/payment-summary');
      } else if (actionType === 'go_reporting') {
        navigate('/reporting');
      } else if (actionType === 'view_po') {
        if (poId) {
          navigate(`/material-order-edit/${poId}`);
        } else {
          navigate('/material-orders');
        }
      } else if (actionType === 'open_quote') {
        navigate(`/quote-preview/${quote.id}`);
      } else if (actionType === 'open_lead') {
        navigate('/leads');
      } else if (actionType === 'go_scheduling') {
        navigate('/scheduling');
      }
    } catch {
      toast({ title: 'Action failed', variant: 'destructive' });
    }
    setLoadingAction(null);
  };

  const filteredQuotes = useMemo(() => quotes.slice(0, limit), [quotes, limit]);

  // Map quote numbers to existing PO IDs for quick lookup
  const quoteToPO = useMemo(() => {
    const map = {};
    materialOrders.forEach(po => {
      if (po.order_number) {
        map[po.order_number] = po.id;
      }
    });
    return map;
  }, [materialOrders]);

  // ── Build action items ──
  const allActionItems = useMemo(() => {
    const items = [];
    const now = new Date();

    // Lead-based action items
    leads.forEach(lead => {
      // New leads unworked for 24+ hours
      if (lead.status === 'New' && lead.date_lead_captured) {
        const hrs = (now - new Date(lead.date_lead_captured)) / 3600000;
        if (hrs > 24 && (role === 'admin' || isSalesRep || role === 'sales_manager')) {
          const assignee = lead.assigned_to_name || lead.assigned_to_email || 'Unassigned';
          items.push({
            id: `lead-new-${lead.id}`,
            type: 'alert',
            quote: { id: lead.id, customer_name: lead.customer_name, status: 'Lead', updated_date: lead.date_lead_captured },
            message: `${assignee} — new lead uncontacted for ${Math.floor(hrs / 24)}d`,
            icon: Bell,
            actionType: 'open_lead',
            actionLabel: 'View Lead',
            actionIcon: ExternalLink,
            isLead: true,
          });
        }
      }
      // In Progress leads with no site visit date
      if (lead.status === 'In Progress' && !lead.site_visit_date && (role === 'admin' || isSalesRep || role === 'sales_manager')) {
        const assignee = lead.assigned_to_name || lead.assigned_to_email || 'Unassigned';
        items.push({
          id: `lead-visit-${lead.id}`,
          type: 'warning',
          quote: { id: lead.id, customer_name: lead.customer_name, status: 'Lead', updated_date: lead.updated_date },
          message: `${assignee} — in progress, no site visit scheduled`,
          icon: CalendarDays,
          actionType: 'open_lead',
          actionLabel: 'View Lead',
          actionIcon: ExternalLink,
          isLead: true,
        });
      }
      // Stale In Progress leads (7+ days)
      if (lead.status === 'In Progress' && lead.updated_date) {
        const hrs = (now - new Date(lead.updated_date)) / 3600000;
        if (hrs > 168 && (role === 'admin' || isSalesRep || role === 'sales_manager')) {
          const assignee = lead.assigned_to_name || lead.assigned_to_email || 'Unassigned';
          items.push({
            id: `lead-stale-${lead.id}`,
            type: 'warning',
            quote: { id: lead.id, customer_name: lead.customer_name, status: 'Lead', updated_date: lead.updated_date },
            message: `${assignee} — stale lead, no update in ${Math.floor(hrs / 24)}d`,
            icon: AlertTriangle,
            actionType: 'open_lead',
            actionLabel: 'View Lead',
            actionIcon: ExternalLink,
            isLead: true,
          });
        }
      }
    });

    quotes.forEach(q => {
      if (q.customer_signature && !q.rep_signature && !q.signed_contract_url && (role === 'admin' || role === 'sales_manager' || isSalesRep)) {
        const repName = q.sales_rep_name || q.sales_rep_email || 'Sales Rep';
        items.push({ id: `sig-${q.id}`, type: 'warning', quote: q, message: `${repName} — awaiting rep signature`, icon: FileText, actionType: 'remind_rep', actionLabel: 'Remind Rep', actionIcon: Bell });
      }
      if (q.status === 'Sent' && q.updated_date) {
        const hrs = (now - new Date(q.updated_date)) / 3600000;
        if (hrs > 48 && (role === 'admin' || isSalesRep || role === 'sales_manager')) {
          const repName = q.sales_rep_name || q.sales_rep_email || 'Sales Rep';
          items.push({ id: `cold-${q.id}`, type: 'alert', quote: q, message: `${repName} — sent ${Math.floor(hrs / 24)}d ago, no response`, icon: AlertTriangle, actionType: 'open_quote', actionLabel: 'View Quote', actionIcon: ExternalLink });
        }
      }
      if (q.status === 'Sold' && (role === 'admin' || role === 'po_orderer')) {
        const existingPOId = quoteToPO[q.quote_number];
        const responsible = nameList(['po_orderer']);
        const label = responsible ? `${responsible} — materials may need ordering` : 'Materials may need ordering';
        items.push({
          id: `mat-${q.id}`,
          type: 'info',
          quote: q,
          message: label,
          icon: Package,
          actionType: 'view_po',
          actionLabel: 'View PO',
          actionIcon: Eye,
          poId: existingPOId,
        });
      }
      if (q.status === 'Sold' && !q.scheduling_notified && (role === 'admin' || role === 'scheduling')) {
        const responsible = nameList(['scheduling']);
        const label = responsible ? `${responsible} — needs trade scheduling` : 'Needs trade scheduling';
        items.push({ id: `sched-${q.id}`, type: 'info', quote: q, message: label, icon: CalendarDays, actionType: 'go_scheduling', actionLabel: 'Schedule', actionIcon: CalendarDays });
      }
      if (q.status === 'Sold' && (role === 'admin' || role === 'finance')) {
        const responsible = nameList(['finance']);
        const label = responsible ? `${responsible} — verify payment 1` : 'Finance — verify payment 1';
        items.push({ id: `pay-${q.id}`, type: 'warning', quote: q, message: label, icon: DollarSign, actionType: 'go_payment_summary', actionLabel: 'Payment Summary', actionIcon: ExternalLink });
      }
      if (q.documentation_status === 'flagged' && (role === 'admin' || role === 'finance')) {
        const responsible = nameList(['finance']);
        const label = responsible ? `${responsible} — documentation flagged, commission blocked` : 'Documentation flagged — commission blocked';
        items.push({ id: `doc-${q.id}`, type: 'alert', quote: q, message: label, icon: AlertTriangle, actionType: 'go_reporting', actionLabel: 'View Report', actionIcon: ExternalLink });
      }
    });

    return items;
  }, [quotes, role, isSalesRep, usersByRole, quoteToPO]);

  // ── Dependency map: for each quote, list what action types are pending ──
  // This lets us show a "blocking" chain on each action item
  const quoteDependencies = useMemo(() => {
    const map = {}; // quoteId -> string[]
    allActionItems.forEach(item => {
      const qid = item.quote?.id;
      if (!qid) return;
      if (!map[qid]) map[qid] = [];
      map[qid].push(item.actionType);
    });
    return map;
  }, [allActionItems]);

  // Human-readable dep labels
  const DEP_LABELS = {
    remind_rep:         'Rep signature pending',
    open_quote:         'Quote cold — no customer response',
    create_po:          'Materials PO not yet issued',
    go_scheduling:      'Trade scheduling needed',
    go_payment_summary: 'Payment 1 not verified',
    go_reporting:       'Documentation flagged',
  };

  function getDependencies(item) {
    const allForQuote = quoteDependencies[item.quote?.id] || [];
    // Return blockers that are NOT this item itself
    return allForQuote
      .filter(dep => dep !== item.actionType)
      .map(dep => DEP_LABELS[dep])
      .filter(Boolean);
  }

  // Pinned items (role-filtered) — float to top
  const pinnedIds = useMemo(() => {
    const relevant = pins.filter(p => p.target_roles.length === 0 || p.target_roles.includes(role));
    return new Set(relevant.map(p => p.item_id));
  }, [pins, role]);

  const pinRecordFor = (itemId) => pins.find(p => p.item_id === itemId && p.is_active);

  const visibleItems = useMemo(() => {
    const filtered = allActionItems.filter(i => !snoozed[i.id] && !dismissed[i.id]);
    const pinned   = filtered.filter(i => pinnedIds.has(i.id));
    const rest     = filtered.filter(i => !pinnedIds.has(i.id));
    return [...pinned, ...rest].slice(0, 10);
  }, [allActionItems, snoozed, dismissed, pinnedIds]);

  const snoozeCount  = Object.keys(snoozed).length;
  const dismissCount = Object.keys(dismissed).length;

  // ── Render action item row ──
  const renderItem = (item) => {
    const Icon = item.icon;
    const stage = STAGE_CONFIG[item.quote.status] || {};
    const urgency = getUrgency(item);
    const uStyle = URGENCY_STYLES[urgency.level];
    const isPinned = pinnedIds.has(item.id);
    const pinRecord = pinRecordFor(item.id);
    const { name: assigneeName, rest: messageRest } = parseAssigneeFromMessage(item.message);
    const isSelected = selected.has(item.id);

    return (
      <div
        key={item.id}
        className={`flex items-center gap-2 px-4 py-3 hover:bg-muted/20 cursor-pointer transition-colors ${uStyle.row} ${isSelected ? 'bg-primary/5' : ''} ${isPinned ? 'border-l-4 border-l-primary' : ''}`}
        onClick={() => bulkMode ? toggleSelect(item.id) : (item.isLead ? navigate('/leads') : navigate(`/quote/${item.quote.id}`))}
      >
        {/* Bulk checkbox */}
        {bulkMode && (
          <Checkbox
            checked={isSelected}
            onCheckedChange={() => toggleSelect(item.id)}
            onClick={e => e.stopPropagation()}
            className="shrink-0"
          />
        )}

        {/* Type icon */}
        <div className={`p-1.5 rounded-lg shrink-0 ${item.type === 'alert' ? 'bg-red-100' : item.type === 'warning' ? 'bg-amber-100' : 'bg-blue-100'}`}>
          <Icon className={`w-3.5 h-3.5 ${item.type === 'alert' ? 'text-red-600' : item.type === 'warning' ? 'text-amber-600' : 'text-blue-600'}`} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-medium truncate">{item.quote.customer_name}</p>
            {isPinned && <Pin className="w-3 h-3 text-primary shrink-0" />}
            {urgency.label && (
              <span className={`text-xs px-1.5 py-0.5 rounded-full flex items-center gap-1 ${uStyle.badge}`}>
                <span className={`w-1.5 h-1.5 rounded-full inline-block ${uStyle.dot}`} />
                {urgency.label}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {assigneeName ? (
              <>
                <AssigneePopover name={assigneeName} allUsers={allUsers} />
                {' — '}{messageRest}
              </>
            ) : item.message}
          </p>
          {/* Dependency chain */}
          {(() => {
            const deps = getDependencies(item);
            if (deps.length === 0) return null;
            return (
              <div className="flex items-center gap-1 mt-1 flex-wrap">
                <span className="text-xs text-muted-foreground/60">Also pending:</span>
                {deps.map((dep, i) => (
                  <span key={i} className="text-xs bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-full">
                    {dep}
                  </span>
                ))}
              </div>
            );
          })()}
        </div>

        {/* Actions */}
        {!bulkMode && (
          <div className="flex items-center gap-1 shrink-0">
            <span className={`text-xs font-medium px-2 py-0.5 rounded-full hidden sm:inline ${stage.color || 'bg-slate-100 text-slate-600'}`}>
              {item.quote.status}
            </span>
            {item.actionType && (
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1 shrink-0"
                disabled={loadingAction === item.id}
                onClick={(e) => handleQuickAction(item, e)}
              >
                <item.actionIcon className="w-3 h-3" />
                <span className="hidden sm:inline">{item.actionLabel}</span>
              </Button>
            )}
            {canPin && (
              isPinned && pinRecord ? (
                <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-primary hover:text-primary/70"
                  title="Unpin" onClick={(e) => handleUnpin(pinRecord.id, e)}>
                  <PinOff className="w-3.5 h-3.5" />
                </Button>
              ) : (
                <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-primary"
                  title="Pin for roles" onClick={(e) => openPinDialog(item, e)}>
                  <Pin className="w-3.5 h-3.5" />
                </Button>
              )
            )}
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-amber-600"
              title="Snooze 24h" onClick={(e) => handleSnooze(item, e)}>
              <BellOff className="w-3.5 h-3.5" />
            </Button>
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-red-500"
              title="Dismiss for 30 days" onClick={(e) => handleDismiss(item, e)}>
              <X className="w-3.5 h-3.5" />
            </Button>
            <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Smart Activity Summary */}
      <ActivitySummaryCard actionItems={allActionItems} logs={logs} role={role} leads={leads} />

      {/* Action Items */}
      {visibleItems.length > 0 && (
        <Card className="overflow-hidden border-l-4 border-l-amber-400">
          {/* Header */}
          <div className="px-5 py-3 border-b bg-amber-50 flex items-center gap-2 flex-wrap">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <h3 className="text-sm font-semibold text-amber-800">Action Items ({visibleItems.length})</h3>
            <div className="flex items-center gap-1.5 ml-auto">
              {(snoozeCount > 0 || dismissCount > 0) && (
                <span className="text-xs text-amber-600 flex items-center gap-1">
                  <BellOff className="w-3 h-3" />
                  {snoozeCount + dismissCount} hidden
                </span>
              )}
              <Button
                size="sm" variant={bulkMode ? 'default' : 'outline'}
                className="h-7 text-xs gap-1"
                onClick={() => { setBulkMode(b => !b); setSelected(new Set()); }}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                {bulkMode ? 'Cancel' : 'Bulk'}
              </Button>
            </div>
          </div>

          {/* Bulk action toolbar */}
          {bulkMode && (
            <div className="px-5 py-2 bg-primary/5 border-b flex items-center gap-3 flex-wrap">
              <span className="text-xs text-muted-foreground">{selected.size} selected</span>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1" disabled={selected.size === 0} onClick={bulkSnooze}>
                <BellOff className="w-3 h-3" /> Snooze 24h
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-red-600 hover:text-red-700" disabled={selected.size === 0} onClick={bulkDismiss}>
                <X className="w-3 h-3" /> Dismiss 30d
              </Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs gap-1 ml-auto" onClick={() => setSelected(new Set(Array.from(visibleItems.map(i => i.id))))}>
                Select All
              </Button>
            </div>
          )}

          <div className="divide-y">
            {visibleItems.map(renderItem)}
          </div>
        </Card>
      )}

      {/* Job Stage Tracker */}
      {showQuoteStages && filteredQuotes.length > 0 && (
        <Card className="overflow-hidden">
          <div className="px-5 py-3 border-b flex items-center gap-2">
            <Wrench className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-semibold">Recent Jobs & Stages</h3>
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
          <button
            className="w-full px-5 py-3 border-b flex items-center gap-2 hover:bg-muted/20 transition-colors"
            onClick={() => setExpandedSections(s => ({ ...s, activityLog: !s.activityLog }))}
          >
            <Activity className="w-4 h-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Recent Activity</h3>
            <span className="ml-auto text-xs text-muted-foreground">
              {expandedSections.activityLog ? '▼' : '▶'}
            </span>
          </button>
          {expandedSections.activityLog && (
            <>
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
            </>
          )}
        </Card>
      )}

      {/* Pin dialog */}
      <PinActionDialog
        open={pinDialogOpen}
        onOpenChange={setPinDialogOpen}
        item={pinTarget}
        onPin={handlePin}
      />
    </div>
  );
}