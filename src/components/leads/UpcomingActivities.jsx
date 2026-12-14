import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
// QA_CONFIG kept for reference but quick actions are now rendered inline
import {
  CalendarClock, Phone, Mail, MessageSquareText, StickyNote, CheckCircle2, AlertTriangle,
  Clock, UserX, TrendingDown, ChevronDown, ChevronUp, BellOff, X,
  CalendarCheck, FileText, PhoneCall, Check
} from 'lucide-react';
import { format, isToday, isTomorrow, isPast, differenceInDays, addHours } from 'date-fns';
import { useToast } from '@/components/ui/use-toast';
import { markCallPreQualified } from '@/lib/leadPreQualification';

// ── LocalStorage snooze/dismiss ──────────────────────────────────────────────
const SNOOZE_KEY = 'lead_actions_snoozed';
const DISMISS_KEY = 'lead_actions_dismissed';

function getStorage(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const data = JSON.parse(raw);
    const now = Date.now();
    const cleaned = Object.fromEntries(Object.entries(data).filter(([, exp]) => exp > now));
    if (Object.keys(cleaned).length !== Object.keys(data).length) localStorage.setItem(key, JSON.stringify(cleaned));
    return cleaned;
  } catch { return {}; }
}

function setStorage(key, id, expiryMs) {
  const data = getStorage(key);
  data[id] = expiryMs;
  localStorage.setItem(key, JSON.stringify(data));
}

// ── LocalStorage "seen" tracking (drives the new-item flash) ─────────────────
const SEEN_KEY = 'lead_actions_seen';
const SEEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function getSeen() {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (!raw) return {};
    const data = JSON.parse(raw);
    const cutoff = Date.now() - SEEN_TTL_MS;
    return Object.fromEntries(Object.entries(data).filter(([, ts]) => ts > cutoff));
  } catch { return {}; }
}

function markSeenIds(ids) {
  const data = getSeen();
  const now = Date.now();
  ids.forEach(id => { data[id] = now; });
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(data)); } catch { /* storage unavailable */ }
  return data;
}

// ── Type config ──────────────────────────────────────────────────────────────
const TYPE_CONFIG = {
  follow_up: { icon: CalendarClock, label: 'Follow-up', color: 'bg-blue-50 text-blue-700' },
  phone_call: { icon: Phone, label: 'Call', color: 'bg-amber-50 text-amber-700' },
  text: { icon: MessageSquareText, label: 'Text', color: 'bg-teal-50 text-teal-700' },
  email: { icon: Mail, label: 'Email', color: 'bg-purple-50 text-purple-700' },
  note: { icon: StickyNote, label: 'Note', color: 'bg-slate-100 text-slate-600' },
};

function getDateLabel(dateStr) {
  const d = new Date(dateStr);
  if (isToday(d)) return { label: 'Today', cls: 'text-red-600 font-semibold' };
  if (isTomorrow(d)) return { label: 'Tomorrow', cls: 'text-amber-600 font-medium' };
  if (isPast(d)) return { label: format(d, 'MMM d'), cls: 'text-red-500 font-medium' };
  return { label: format(d, 'MMM d'), cls: 'text-slate-500' };
}

// ── Rule-based action items ──────────────────────────────────────────────────
export function buildActionItems(leads) {
  const items = [];
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const tomorrowStr = new Date(now.getTime() + 86400000).toISOString().split('T')[0];

  leads.forEach(lead => {
    if (['Lost', 'Sold', 'No Opportunity'].includes(lead.status)) return;

    const updatedDaysAgo = lead.updated_date ? differenceInDays(now, new Date(lead.updated_date)) : null;
    const createdDaysAgo = lead.created_date ? differenceInDays(now, new Date(lead.created_date)) : null;

    // New lead not contacted in 2+ days
    if (lead.status === 'New' && createdDaysAgo >= 2) {
      items.push({
        id: `new-stale-${lead.id}`, icon: AlertTriangle, color: 'bg-red-50 text-red-600',
        title: 'New lead needs first contact',
        customer: lead.customer_name,
        detail: `Created ${createdDaysAgo}d ago — no activity yet`,
        urgency: 'high', lead,
        quickActions: ['log_call', 'schedule_followup'],
      });
    }

    // In Progress stale 5+ days
    if (lead.status === 'In Progress' && updatedDaysAgo >= 5) {
      items.push({
        id: `stale-ip-${lead.id}`, icon: Clock, color: 'bg-amber-50 text-amber-600',
        title: 'Follow up with customer',
        customer: lead.customer_name,
        detail: `In Progress — last updated ${updatedDaysAgo}d ago`,
        urgency: 'medium', lead,
        quickActions: ['log_call', 'schedule_followup'],
      });
    }

    // Pending stale 7+ days
    if (lead.status === 'Pending' && updatedDaysAgo >= 7) {
      items.push({
        id: `stale-pending-${lead.id}`, icon: TrendingDown, color: 'bg-orange-50 text-orange-600',
        title: 'Pending lead going cold',
        customer: lead.customer_name,
        detail: `Pending for ${updatedDaysAgo}d — consider reaching out`,
        urgency: 'medium', lead,
        quickActions: ['log_call', 'schedule_followup'],
      });
    }

    // Unassigned lead
    if (!lead.assigned_to_email) {
      items.push({
        id: `unassigned-${lead.id}`, icon: UserX, color: 'bg-slate-100 text-slate-600',
        title: 'Lead unassigned',
        customer: lead.customer_name,
        detail: 'No sales rep assigned',
        urgency: 'low', lead,
        quickActions: [],
      });
    }

    // Site visit today or tomorrow
    if (lead.site_visit_date && (lead.site_visit_date === todayStr || lead.site_visit_date === tomorrowStr)) {
      items.push({
        id: `site-visit-${lead.id}`, icon: CalendarCheck, color: 'bg-emerald-50 text-emerald-700',
        title: lead.site_visit_date === todayStr ? 'Site visit TODAY' : 'Site visit TOMORROW',
        customer: lead.customer_name,
        detail: `Scheduled for ${format(new Date(lead.site_visit_date + 'T12:00:00'), 'EEEE, MMM d')}`,
        urgency: lead.site_visit_date === todayStr ? 'high' : 'medium', lead,
        quickActions: ['create_quote'],
      });
    }

    // In Progress 7+ days, no quote yet
    if (lead.status === 'In Progress' && updatedDaysAgo >= 7 && !lead.quote_created_from_site_visit) {
      items.push({
        id: `no-quote-${lead.id}`, icon: FileText, color: 'bg-purple-50 text-purple-600',
        title: 'No quote created yet',
        customer: lead.customer_name,
        detail: `In Progress for ${updatedDaysAgo}d — consider creating a quote`,
        urgency: 'medium', lead,
        quickActions: ['create_quote'],
      });
    }
  });

  const order = { high: 0, medium: 1, low: 2 };
  return items.sort((a, b) => order[a.urgency] - order[b.urgency]).slice(0, 12);
}



export default function UpcomingActivities({ currentUser, leads, isAdmin, onLeadClick, onCreateQuote }) {
  const today = new Date().toISOString().split('T')[0];
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [snoozed, setSnoozed]     = useState(() => getStorage(SNOOZE_KEY));
  const [dismissed, setDismissed] = useState(() => getStorage(DISMISS_KEY));
  const [openSections, setOpenSections] = useState({ actions: true, overdue: true, upcoming: true });
  const [cardCollapsed, setCardCollapsed] = useState(true);

  const toggleSection = (key) => setOpenSections(p => ({ ...p, [key]: !p[key] }));

  const handleSnooze = (id, e) => {
    e.stopPropagation();
    setStorage(SNOOZE_KEY, id, addHours(new Date(), 24).getTime());
    setSnoozed(getStorage(SNOOZE_KEY));
    toast({ title: 'Snoozed 24h' });
  };

  const handleDismiss = (id, e) => {
    e.stopPropagation();
    setStorage(DISMISS_KEY, id, addHours(new Date(), 30 * 24).getTime());
    setDismissed(getStorage(DISMISS_KEY));
    toast({ title: 'Dismissed for 30 days' });
  };

  // Track open popovers per action item id + action
  const [openPopovers, setOpenPopovers] = useState({});
  const [callNotes, setCallNotes] = useState({});
  const [followUpData, setFollowUpData] = useState({});
  const [saving, setSaving] = useState({});

  const setPopoverOpen = (key, val) => setOpenPopovers(p => ({ ...p, [key]: val }));
  const isPopoverOpen = (key) => !!openPopovers[key];

  const handleLogCall = async (lead, notes) => {
    const key = `log_call-${lead.id}`;
    setSaving(p => ({ ...p, [key]: true }));
    await base44.entities.LeadActivity.create({
      lead_id: lead.id,
      type: 'phone_call',
      title: 'Phone call logged',
      notes: notes || undefined,
      actor_email: currentUser?.email,
      actor_name: currentUser?.full_name,
    });
    await markCallPreQualified(lead);
    setSaving(p => ({ ...p, [key]: false }));
    setCallNotes(p => ({ ...p, [lead.id]: '' }));
    setPopoverOpen(key, false);
    queryClient.invalidateQueries({ queryKey: ['upcomingActivities'] });
    toast({ title: 'Call logged', description: `Logged for ${lead.customer_name}` });
  };

  const handleScheduleFollowUp = async (lead, date, notes) => {
    if (!date) return;
    const key = `schedule_followup-${lead.id}`;
    setSaving(p => ({ ...p, [key]: true }));
    await base44.entities.LeadActivity.create({
      lead_id: lead.id,
      type: 'follow_up',
      title: 'Follow-up scheduled',
      notes: notes || undefined,
      follow_up_date: date,
      actor_email: currentUser?.email,
      actor_name: currentUser?.full_name,
    });
    setSaving(p => ({ ...p, [key]: false }));
    setFollowUpData(p => ({ ...p, [lead.id]: {} }));
    setPopoverOpen(key, false);
    queryClient.invalidateQueries({ queryKey: ['upcomingActivities'] });
    toast({ title: 'Follow-up scheduled', description: `Set for ${format(new Date(date + 'T12:00:00'), 'MMM d, yyyy')}` });
  };

  const handleCreateQuote = (lead, e) => {
    e.stopPropagation();
    onCreateQuote?.(lead);
    if (!onCreateQuote) onLeadClick?.(lead);
  };

  const { data: activities = [], isLoading } = useQuery({
    queryKey: ['upcomingActivities', currentUser?.email],
    queryFn: () =>
      isAdmin
        ? base44.entities.LeadActivity.filter({ type: 'follow_up' }, 'follow_up_date', 100)
        : base44.entities.LeadActivity.filter({ type: 'follow_up', actor_email: currentUser.email }, 'follow_up_date', 100),
    enabled: !!currentUser,
  });

  const scheduledUpcoming = activities
    .filter(a => a.follow_up_date && a.follow_up_date >= today)
    .sort((a, b) => a.follow_up_date.localeCompare(b.follow_up_date))
    .slice(0, 8);

  const overdueActivities = activities.filter(a => a.follow_up_date && a.follow_up_date < today);

  const allActionItems = useMemo(() => buildActionItems(leads), [leads]);
  const actionItems = allActionItems.filter(i => !snoozed[i.id] && !dismissed[i.id]);

  const leadMap = Object.fromEntries(leads.map(l => [l.id, l]));

  // Items that arrived since this user last looked at the card — they flash
  // until they have been on screen for a moment.
  const [seen, setSeen] = useState(() => getSeen());
  const newIds = useMemo(() => {
    const ids = [
      ...actionItems.map(i => i.id),
      ...overdueActivities.map(a => `overdue-${a.id}`),
      ...scheduledUpcoming.map(a => `upcoming-${a.id}`),
    ];
    return new Set(ids.filter(id => !seen[id]));
  }, [actionItems, overdueActivities, scheduledUpcoming, seen]);

  // Once the card is open the new rows have been seen: stop the flash a few
  // seconds later so the next visit starts clean.
  useEffect(() => {
    if (cardCollapsed || newIds.size === 0) return;
    const t = setTimeout(() => setSeen(markSeenIds([...newIds])), 8000);
    return () => clearTimeout(t);
  }, [cardCollapsed, newIds]);

  if (isLoading) return null;
  // Still show the summary card if there are leads, even if no action items yet
  if (actionItems.length === 0 && scheduledUpcoming.length === 0 && overdueActivities.length === 0) return null;

  const hiddenCount = Object.keys(snoozed).length + Object.keys(dismissed).length;

  // ── Row renderer ──
  const ActionRow = ({ item }) => {
    const Icon = item.icon;
    const isNew = newIds.has(item.id);
    return (
      <div
        className={`flex items-start gap-3 py-3 px-5 -mx-5 hover:bg-muted/20 cursor-pointer transition-colors group ${isNew ? 'lead-item-flash' : ''}`}
        onClick={() => onLeadClick?.(item.lead)}
      >
        <div className={`p-1.5 rounded-md ${item.color} shrink-0 mt-0.5`}>
          <Icon className="w-3.5 h-3.5" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">
            {item.title}
            {isNew && <span className="ml-1.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded-full align-middle">New</span>}
          </p>
          <p className="text-xs text-muted-foreground">{item.customer}</p>
          <p className="text-xs text-muted-foreground/70 mt-0.5">{item.detail}</p>
          {/* Quick actions */}
          {item.quickActions?.length > 0 && (
            <div className="flex gap-1.5 mt-1.5 flex-wrap" onClick={e => e.stopPropagation()}>
              {item.quickActions.includes('log_call') && (
                <Popover
                  open={isPopoverOpen(`log_call-${item.lead.id}`)}
                  onOpenChange={val => setPopoverOpen(`log_call-${item.lead.id}`, val)}
                >
                  <PopoverTrigger asChild>
                    <Button size="sm" variant="outline" className="h-6 text-xs px-2 gap-1">
                      <PhoneCall className="w-3 h-3" /> Log Call
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-72 p-3" align="start">
                    <p className="text-xs font-semibold mb-2">Log call — {item.customer}</p>
                    <Textarea
                      placeholder="Notes (optional)..."
                      className="text-xs min-h-[64px] resize-none mb-2"
                      value={callNotes[item.lead.id] || ''}
                      onChange={e => setCallNotes(p => ({ ...p, [item.lead.id]: e.target.value }))}
                    />
                    <Button
                      size="sm" className="w-full h-7 text-xs"
                      disabled={!!saving[`log_call-${item.lead.id}`]}
                      onClick={() => handleLogCall(item.lead, callNotes[item.lead.id])}
                    >
                      <Check className="w-3 h-3 mr-1" />
                      {saving[`log_call-${item.lead.id}`] ? 'Saving...' : 'Save Call'}
                    </Button>
                  </PopoverContent>
                </Popover>
              )}
              {item.quickActions.includes('schedule_followup') && (
                <Popover
                  open={isPopoverOpen(`schedule_followup-${item.lead.id}`)}
                  onOpenChange={val => setPopoverOpen(`schedule_followup-${item.lead.id}`, val)}
                >
                  <PopoverTrigger asChild>
                    <Button size="sm" variant="outline" className="h-6 text-xs px-2 gap-1">
                      <CalendarClock className="w-3 h-3" /> Schedule Follow-up
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-72 p-3" align="start">
                    <p className="text-xs font-semibold mb-2">Schedule follow-up — {item.customer}</p>
                    <label className="text-xs text-muted-foreground mb-1 block">Date</label>
                    <Input
                      type="date"
                      className="text-xs h-8 mb-2"
                      min={new Date().toISOString().split('T')[0]}
                      value={followUpData[item.lead.id]?.date || ''}
                      onChange={e => setFollowUpData(p => ({ ...p, [item.lead.id]: { ...p[item.lead.id], date: e.target.value } }))}
                    />
                    <Textarea
                      placeholder="Notes (optional)..."
                      className="text-xs min-h-[56px] resize-none mb-2"
                      value={followUpData[item.lead.id]?.notes || ''}
                      onChange={e => setFollowUpData(p => ({ ...p, [item.lead.id]: { ...p[item.lead.id], notes: e.target.value } }))}
                    />
                    <Button
                      size="sm" className="w-full h-7 text-xs"
                      disabled={!followUpData[item.lead.id]?.date || !!saving[`schedule_followup-${item.lead.id}`]}
                      onClick={() => handleScheduleFollowUp(item.lead, followUpData[item.lead.id]?.date, followUpData[item.lead.id]?.notes)}
                    >
                      <Check className="w-3 h-3 mr-1" />
                      {saving[`schedule_followup-${item.lead.id}`] ? 'Saving...' : 'Schedule'}
                    </Button>
                  </PopoverContent>
                </Popover>
              )}
              {item.quickActions.includes('create_quote') && (
                <Button size="sm" variant="outline" className="h-6 text-xs px-2 gap-1"
                  onClick={(e) => handleCreateQuote(item.lead, e)}>
                  <FileText className="w-3 h-3" /> Create Quote
                </Button>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
            item.urgency === 'high' ? 'bg-red-50 text-red-600' :
            item.urgency === 'medium' ? 'bg-amber-50 text-amber-600' :
            'bg-slate-100 text-slate-500'
          }`}>{item.urgency}</span>
          <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-muted-foreground hover:text-amber-500"
            title="Snooze 24h" onClick={(e) => handleSnooze(item.id, e)}>
            <BellOff className="w-3 h-3" />
          </Button>
          <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-muted-foreground hover:text-red-500"
            title="Dismiss 30 days" onClick={(e) => handleDismiss(item.id, e)}>
            <X className="w-3 h-3" />
          </Button>
        </div>
      </div>
    );
  };

  const SectionHeader = ({ sectionKey, label, count, badgeClass }) => (
    <button
      className="w-full flex items-center justify-between py-2 text-left hover:opacity-80 transition-opacity"
      onClick={() => toggleSection(sectionKey)}
    >
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
        {count > 0 && <Badge className={`text-xs ${badgeClass}`}>{count}</Badge>}
      </div>
      {openSections[sectionKey] ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Action Items & Activities Card — only if there's content */}
      {(actionItems.length > 0 || scheduledUpcoming.length > 0 || overdueActivities.length > 0) && (
        <Card className={`p-5 ${newIds.size > 0 ? 'lead-card-flash' : ''}`}>
          {/* Header (collapsible) */}
          <button
            type="button"
            className="w-full flex items-center justify-between text-left hover:opacity-80 transition-opacity"
            onClick={() => setCardCollapsed(v => !v)}
          >
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-semibold">Action Items & Activities</h3>
            </div>
            <div className="flex gap-1.5 flex-wrap items-center justify-end">
              {newIds.size > 0 && (
                <Badge className="border border-amber-400/70 bg-amber-100 text-amber-900 text-xs hover:bg-amber-100 dark:bg-amber-500/20 dark:text-amber-200 dark:hover:bg-amber-500/20" title="Items that arrived since you last looked">{newIds.size} new</Badge>
              )}
              {actionItems.filter(i => i.urgency === 'high').length > 0 && (
                <Badge className="border border-red-300 bg-red-50 text-red-700 text-xs hover:bg-red-50 dark:border-red-500/50 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/15">
                  {actionItems.filter(i => i.urgency === 'high').length} urgent
                </Badge>
              )}
              {overdueActivities.length > 0 && (
                <Badge className="border border-orange-300 bg-orange-50 text-orange-700 text-xs hover:bg-orange-50 dark:border-orange-500/50 dark:bg-orange-500/15 dark:text-orange-300 dark:hover:bg-orange-500/15">{overdueActivities.length} overdue</Badge>
              )}
              {hiddenCount > 0 && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <BellOff className="w-3 h-3" />{hiddenCount} hidden
                </span>
              )}
              {cardCollapsed
                ? <ChevronDown className="w-4 h-4 text-muted-foreground" />
                : <ChevronUp className="w-4 h-4 text-muted-foreground" />}
            </div>
          </button>

          <div className={`space-y-0 max-h-[60vh] overflow-y-auto pr-2 mt-3 ${cardCollapsed ? 'hidden' : ''}`}>
            {/* ── Action Items section ── */}
            {actionItems.length > 0 && (
              <div className="border-t pt-1">
                <SectionHeader sectionKey="actions" label="Action Items" count={actionItems.length} badgeClass="bg-amber-50 text-amber-700" />
                {openSections.actions && (
                  <div className="divide-y divide-border">
                    {actionItems.map(item => <ActionRow key={item.id} item={item} />)}
                  </div>
                )}
              </div>
            )}

            {/* ── Overdue follow-ups ── */}
            {overdueActivities.length > 0 && (
              <div className="border-t pt-1">
                <SectionHeader sectionKey="overdue" label="Overdue Follow-ups" count={overdueActivities.length} badgeClass="bg-red-50 text-red-700" />
                {openSections.overdue && (
                  <div className="divide-y divide-border">
                    {overdueActivities.map(a => {
                      const lead = leadMap[a.lead_id];
                      const cfg = TYPE_CONFIG[a.type] || TYPE_CONFIG.follow_up;
                      const Icon = cfg.icon;
                      return (
                        <div key={`overdue-${a.id}`} className={`flex items-start gap-3 py-3 ${newIds.has(`overdue-${a.id}`) ? 'lead-item-flash' : ''}`}>
                          <div className="p-1.5 rounded-md bg-red-50 text-red-600 shrink-0 mt-0.5">
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{a.title || cfg.label}</p>
                            {lead && <p className="text-xs text-muted-foreground">{lead.customer_name}</p>}
                            {a.notes && <p className="text-xs text-muted-foreground/70 truncate mt-0.5">{a.notes}</p>}
                          </div>
                          <span className="text-xs shrink-0 text-red-500 font-medium">{format(new Date(a.follow_up_date), 'MMM d')}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ── Upcoming scheduled ── */}
            <div className="border-t pt-1">
              <SectionHeader sectionKey="upcoming" label="Upcoming Follow-ups" count={scheduledUpcoming.length} badgeClass="bg-blue-50 text-blue-700" />
              {openSections.upcoming && (
                scheduledUpcoming.length === 0 ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground py-3">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    No upcoming follow-ups scheduled.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {scheduledUpcoming.map(a => {
                      const lead = leadMap[a.lead_id];
                      const cfg = TYPE_CONFIG[a.type] || TYPE_CONFIG.follow_up;
                      const Icon = cfg.icon;
                      const dateInfo = getDateLabel(a.follow_up_date);
                      return (
                        <div key={a.id} className={`flex items-start gap-3 py-3 ${newIds.has(`upcoming-${a.id}`) ? 'lead-item-flash' : ''}`}>
                          <div className={`p-1.5 rounded-md ${cfg.color} shrink-0 mt-0.5`}>
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{a.title || cfg.label}</p>
                            {lead && <p className="text-xs text-muted-foreground">{lead.customer_name}</p>}
                            {a.notes && <p className="text-xs text-muted-foreground/70 truncate mt-0.5">{a.notes}</p>}
                          </div>
                          <span className={`text-xs shrink-0 ${dateInfo.cls}`}>{dateInfo.label}</span>
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}