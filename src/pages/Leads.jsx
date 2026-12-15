import { logSiteVisitChange } from '@/lib/siteVisitLog';
import { CONTACT_TYPES, staleLeads } from '@/lib/leadContact';
import { doNowItems, nextStepByLead, setAsideOf } from '@/lib/consultantWork';
import { repeatCustomerIndex } from '@/lib/repeatCustomers';
import { TEAM_COLUMNS } from '@/lib/managerWork';
import useQuoteEngagement from '@/lib/useQuoteEngagement';
import { useManagerScope } from '@/lib/managerRegions';
import ManagerRegionSwitch from '@/components/ManagerRegionSwitch';
import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Plus, UserCheck, AlertTriangle, Upload, Hammer, FileText, Filter, FileDown } from 'lucide-react';
import LeadsTable from '@/components/leads/LeadsTable';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Link, useSearchParams } from 'react-router-dom';
import LeadsByRepChart from '@/components/leads/LeadsByRepChart';
import { exportLeadsToExcel } from '@/lib/exportLeadsExcel';
import { customerMatchEmail } from '@/lib/genericEmail';
import LeadDetailDialog from '@/components/leads/LeadDetailDialog';
import FollowUpCalendar from '@/components/leads/FollowUpCalendar';
import BulkImportDialog from '@/components/leads/BulkImportDialog';
import LeadFormFields from '@/components/leads/LeadFormFields';
import { canWriteLeadAssignment, isSalesConsultant, withoutLeadAssignment, claimLeadForSelf } from '@/lib/leadAssignment';
import UpcomingActivities from '@/components/leads/UpcomingActivities';
import NonactionedLeadsBanner from '@/components/leads/NonactionedLeadsBanner';
import LeadsGlobalFilters from '@/components/leads/LeadsGlobalFilters';
import LeadsSummaryCard from '@/components/leads/LeadsSummaryCard';
import NewQuoteDialog from '@/components/quote/NewQuoteDialog';
import ConfirmDeleteDialog from '@/components/ui/ConfirmDeleteDialog';
import { SOURCES, LEAD_STATUSES, CANADIAN_REGIONS, DEFAULT_RENOVATION_TYPES, EMPTY_FORM, generatePrivateLeadNumber } from '@/lib/leadFormConfig';
import LeadsAnalytics from '@/components/leads/LeadsAnalytics';
import RegionDashboard from '@/components/leads/RegionDashboard';
import { LEAD_TYPES } from '@/lib/leadTypeMap';
import { requiresClosingReason, needsCheckBack, checkBackAnswered } from '@/lib/closingReasons';
import { matchesLeadSourceGroup } from '@/lib/leadSourceGroups';
import { useAllUsers } from '@/lib/useAllUsers';
import { useLanguage } from '@/lib/LanguageContext';
import useFrenchDomTranslation from '@/lib/i18n/useFrenchDomTranslation';

const STATUS_COLORS = {
  New: 'bg-blue-50 text-blue-700',
  'In Progress': 'bg-amber-50 text-amber-700',
  'On Hold': 'bg-slate-100 text-slate-700',
  Pending: 'bg-purple-50 text-purple-700',
  Lost: 'bg-red-50 text-red-700',
  Sold: 'bg-emerald-50 text-emerald-700',
  'No Opportunity': 'bg-slate-100 text-slate-700',
};

// One shared empty list: a new [] on every render made the "needs attention" rules re-run on each tab switch.
const NO_ROWS = [];
// New UI: On Hold and Pending are one filter for now (nobody could say how they differ).
const HOLD_STATUSES = ['On Hold', 'Pending'];
const matchesStatus = (status, filter) => filter === 'All' || (filter === 'Hold' ? HOLD_STATUSES.includes(status) : status === filter);
// What-to-do chips on the Needs attention tab: the same groups as Team today, plus customer replies.
const WORK_CHIPS = [...TEAM_COLUMNS, { id: 'reply', label: 'Customer replied', title: 'The customer wrote back', kinds: ['customer_reply'] }];

export default function Leads({ hideSearch = false, externalSearch, externalStatus, externalSourceGroup, forcedView }) {
  const { label, t } = useLanguage();
  // The list, its filters and the activity cards write their labels in the
  // markup; this applies the reviewed French wording to what is rendered.
  useFrenchDomTranslation();
  // Persist search + filters to sessionStorage so navigating away and coming
  // back (browser back / in-app navigation) restores the same view.
  const FILTER_KEY = 'leadsFilters';
  const storedFilters = useMemo(() => {
    try { return JSON.parse(sessionStorage.getItem(FILTER_KEY) || '{}'); } catch { return {}; }
  }, []);
  const [search, setSearch] = useState(storedFilters.search || '');
  const [statusFilter, setStatusFilter] = useState(storedFilters.statusFilter || 'All');
  const [leadTypeFilter, setLeadTypeFilter] = useState(storedFilters.leadTypeFilter || 'all');
  const [renoFilter, setRenoFilter] = useState(storedFilters.renoFilter || 'all');
  const [repFilter, setRepFilter] = useState(storedFilters.repFilter || 'all');
  const [regionFilter, setRegionFilter] = useState(storedFilters.regionFilter || 'all');
  const [dateFrom, setDateFrom] = useState(storedFilters.dateFrom || '');
  const [dateTo, setDateTo] = useState(storedFilters.dateTo || '');
  const [staleOnly, setStaleOnly] = useState(!!storedFilters.staleOnly);
  // Lead-origin group ('meta' | 'home_depot' | ... | 'all'). Driven by the Sales
  // dashboard's source filter strip when this view is embedded there.
  const [sourceGroupFilter, setSourceGroupFilter] = useState('all');
  const { user: currentUser } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [reasonError, setReasonError] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState(null);
  const [selectedLeadInitialTab, setSelectedLeadInitialTab] = useState('overview');
  const [activeView, setActiveView] = useState(forcedView || 'leads');
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [quotePrompt, setQuotePrompt] = useState(null); // { leadId, quoteId }
  const [showNewQuoteDialog, setShowNewQuoteDialog] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [bulkDeleteTarget, setBulkDeleteTarget] = useState(null);
  const [isPrivateLead, setIsPrivateLead] = useState(false);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const { data: renoSettings = [] } = useQuery({
    queryKey: ['appSettings', 'renovation_types'],
    queryFn: () => base44.entities.AppSettings.filter({ key: 'renovation_types' }),
  });

  const RENOVATION_TYPES = renoSettings.length > 0
    ? (() => { try { return JSON.parse(renoSettings[0].value); } catch { return DEFAULT_RENOVATION_TYPES; } })()
    : DEFAULT_RENOVATION_TYPES;

  // Persist search + filters so the view is restored when returning to this page
  useEffect(() => {
    sessionStorage.setItem(FILTER_KEY, JSON.stringify({
      search, statusFilter, leadTypeFilter, renoFilter, repFilter, regionFilter, dateFrom, dateTo, staleOnly,
    }));
  }, [search, statusFilter, leadTypeFilter, renoFilter, repFilter, regionFilter, dateFrom, dateTo, staleOnly]);

  // When embedded in the Sales dashboard, the global search + quick status
  // filter above the tabs drive this list. Sync them into the local state so
  // all existing filter logic (matchesSearch, matchesOtherFilters, persistence)
  // picks them up automatically. The Sales dashboard only passes these while a
  // lead-focused tab is active, so there's no cross-tab contamination.
  useEffect(() => {
    if (externalSearch !== undefined) setSearch(externalSearch);
  }, [externalSearch]);
  useEffect(() => {
    if (externalStatus !== undefined) setStatusFilter(externalStatus);
  }, [externalStatus]);
  useEffect(() => {
    if (externalSourceGroup !== undefined) setSourceGroupFilter(externalSourceGroup || 'all');
  }, [externalSourceGroup]);

  // When embedded as a forced view (Sales dashboard analytics/regions/calendar
  // tabs), lock the view so the internal toggle can't switch away from it.
  useEffect(() => { if (forcedView) setActiveView(forcedView); }, [forcedView]);

  const isAdmin = currentUser?.role === 'admin';
  const isDataAdmin = currentUser?.role === 'data_admin';
  const isSalesManager = currentUser?.role === 'sales_manager';
  // Roles that oversee the whole pipeline (not just their own leads). They load
  // every lead so the Rep and Region filters — and the Regions view — have the
  // full book to work from.
  const canSeeAllLeads = isAdmin || isDataAdmin || isSalesManager;
  const isForced = !!forcedView;
  // New UI: a sales manager sees their own regions, or all of them (src/lib/managerRegions.js)
  const regionScope = useManagerScope(currentUser);

  // Fetch all leads
  const { data: leads = [], isLoading } = useQuery({
    queryKey: ['leads', currentUser?.email],
    queryFn: () => {
      if (!currentUser) return [];
      if (canSeeAllLeads) return base44.entities.Lead.list('-created_date', 5000);
      return base44.entities.Lead.filter({ assigned_to_email: currentUser.email }, '-created_date', 5000);
    },
    enabled: !!currentUser,
  });

  // Fetch all quotes (to display on lead cards)
  const { data: allQuotes = [] } = useQuery({
    // New UI: a sales manager's next steps need the quotes of every consultant's leads, not the latest 500
    queryKey: ['quotes-for-leads', isSalesManager ? 'team' : 'latest'],
    queryFn: () => base44.entities.Quote.list('-created_date', isSalesManager ? 5000 : 500),
    enabled: !!currentUser,
  });

  // Fetch all reports (for progress tracking)
  const { data: allReports = [] } = useQuery({
    queryKey: ['reports-for-leads'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch all material orders (for progress tracking)
  const { data: allMaterialOrders = [] } = useQuery({
    queryKey: ['material-orders-for-leads'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch online material line items with ETAs (for "Online Materials Ordered" step)
  const { data: onlineMaterialItems = [] } = useQuery({
    queryKey: ['online-material-items-leads'],
    queryFn: () => base44.entities.MaterialLineItem.filter({ source: 'Online', eta: { $exists: true } }, '-created_date', 2000),
    enabled: !!currentUser,
  });

  // Map quote_id → earliest ETA for any online item (triggers "Online Materials Ordered")
  const onlineOrderDateByQuote = useMemo(() => {
    const map = {};
    onlineMaterialItems.forEach(item => {
      if (!item.quote_id || !item.eta) return;
      if (!map[item.quote_id] || item.eta < map[item.quote_id]) {
        map[item.quote_id] = item.eta;
      }
    });
    return map;
  }, [onlineMaterialItems]);

  // Fetch all activity logs (to display on lead cards)
  const { data: allActivityLogs = [] } = useQuery({
    queryKey: ['activity-logs-for-leads'],
    queryFn: () => base44.entities.QuoteActivityLog.list('-created_date', 500),
    enabled: !!currentUser,
  });

  // Fetch lead activity logs (to flag nonactioned leads — no activity in 48h+)
  const { data: allLeadActivities = [] } = useQuery({
    queryKey: ['lead-activities-for-flag', currentUser?.email],
    // New UI: calls, texts and emails of the last 30 days (the list ignores anything older)
    queryFn: () => base44.entities.LeadActivity.filter({ type: { $in: CONTACT_TYPES }, created_date: { $gte: new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString() } }, '-created_date', 5000),
    enabled: !!currentUser,
  });

  // New UI: the consultant's own follow-ups, for the "Needs you now" view
  const { data: myFollowUps = NO_ROWS } = useQuery({
    queryKey: ['lead-followups-mine', currentUser?.email],
    queryFn: () => base44.entities.LeadActivity.filter({ type: 'follow_up', actor_email: currentUser.email }, 'follow_up_date', 500),
    enabled: currentUser?.role === 'user',
  });

  // New UI: a sales manager's "Needs attention" counts every consultant's follow-ups.
  // Follow-ups dated in the last 60 days only: older ones were never marked done (there was
  // no way to) and would bury the current ones.
  const { data: teamFollowUps = NO_ROWS } = useQuery({
    queryKey: ['lead-followups-team'],
    queryFn: () => base44.entities.LeadActivity.filter({ type: 'follow_up', follow_up_date: { $gte: new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString().slice(0, 10) } }, '-follow_up_date', 3000),
    enabled: currentUser?.role === 'sales_manager',
  });

  // Fetch stores for the form
  const { data: stores = [] } = useQuery({
    queryKey: ['stores'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 2000),
  });

  // Full user directory for the Assign To dropdown. useAllUsers uses the
  // server-side listAllUsers helper (service role), so data_admin and other
  // non-admin roles see every assignable user instead of just their own
  // record (which is all User.list() returns under RLS for non-admins).
  const { data: allUsers = [] } = useAllUsers();

  const salesReps = useMemo(() => {
    const list = allUsers.filter(u => u.role !== 'admin');
    // Always include the current user so the Assign dropdown isn't empty
    if (currentUser?.email && !list.some(u => u.email === currentUser.email)) {
      list.push(currentUser);
    }
    return list.sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));
  }, [allUsers, currentUser]);

  // Lookup of user by email (lowercased) so the leads table can resolve the
  // creator's display name from the lead's created_by field.
  const usersByEmail = useMemo(() => {
    const m = {};
    (allUsers || []).forEach(u => { if (u.email) m[u.email.toLowerCase()] = u; });
    if (currentUser?.email && !m[currentUser.email.toLowerCase()]) m[currentUser.email.toLowerCase()] = currentUser;
    return m;
  }, [allUsers, currentUser]);

  // Rep capacity/availability rules (Lead Automation)
  const { data: repCapacityConfigs = [] } = useQuery({
    queryKey: ['rep-capacity-configs'],
    queryFn: () => base44.entities.RepCapacityConfig.list('-created_date', 300),
  });

  // Store → rep routing (Lead Automation)
  const { data: storeAssignments = [] } = useQuery({
    queryKey: ['store-assignments'],
    queryFn: () => base44.entities.StoreAssignment.list('-created_date', 1000),
  });

  // Lead type → rep routing (Lead Automation)
  const { data: leadTypeAssignments = [] } = useQuery({
    queryKey: ['lead-type-assignments'],
    queryFn: () => base44.entities.LeadTypeAssignment.list('-created_date', 1000),
  });

  const OPEN_ASSIGN_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Sent'];
  const openCountByRep = useMemo(() => {
    const m = {};
    leads.forEach(l => {
      if (l.assigned_to_email && OPEN_ASSIGN_STATUSES.includes(l.status)) {
        m[l.assigned_to_email] = (m[l.assigned_to_email] || 0) + 1;
      }
    });
    return m;
  }, [leads]);

  // Distinct (email, name) pairs of reps that appear on leads — drives the global Rep filter.
  const repOptions = useMemo(() =>
    Array.from(new Map(
      leads.filter(l => l.assigned_to_email && l.assigned_to_name).map(l => [l.assigned_to_email, l.assigned_to_name])
    ).entries()),
  [leads]);

  // Open lead card when navigated from global search (?leadId=...)
  useEffect(() => {
    const leadId = searchParams.get('leadId');
    if (leadId && leads.length > 0) {
      setSelectedLeadId(leadId);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, leads]);

  const selectedLead = selectedLeadId ? (leads.find(l => l.id === selectedLeadId) || null) : null;

  // Auto-assign: respect Lead Automation rules (active, leave windows, max open leads),
  // store → rep routing, and lead-type → rep routing; fall back to active rep with the lightest load.
  const autoAssign = (region, storeNumber, renovationType) => {
    if (!salesReps.length) return { email: '', name: '' };

    const cfgByRep = {};
    repCapacityConfigs.forEach(c => { if (c.rep_email) cfgByRep[c.rep_email] = c; });
    const today = new Date().toISOString().slice(0, 10);

    const isAvailable = (email) => {
      const cfg = cfgByRep[email];
      if (!cfg) return true; // no config = available
      if (cfg.is_active === false) return false;
      if (cfg.on_leave) return false;
      if (cfg.leave_start_date) {
        const start = cfg.leave_start_date;
        const end = cfg.leave_end_date || '2999-12-31';
        if (today >= start && today <= end) return false;
      }
      return true;
    };
    const hasCapacity = (email) => {
      const cfg = cfgByRep[email];
      if (!cfg || !cfg.max_open_leads || cfg.max_open_leads <= 0) return true;
      return (openCountByRep[email] || 0) < cfg.max_open_leads;
    };

    const eligible = (r) => r.email && isAvailable(r.email) && hasCapacity(r.email);

    // 1. Reps explicitly routed to this store via StoreAssignment
    const routedRepEmails = storeNumber
      ? storeAssignments.filter(a => a.store_number === storeNumber).map(a => a.rep_email)
      : [];
    const routedReps = routedRepEmails.length
      ? salesReps.filter(r => routedRepEmails.includes(r.email) && eligible(r))
      : [];

    // 2. Reps routed to this lead type via LeadTypeAssignment (when store routing yields no one)
    const typedRepEmails = renovationType
      ? leadTypeAssignments.filter(a => a.renovation_type === renovationType).map(a => a.rep_email)
      : [];
    const typedReps = routedReps.length === 0 && typedRepEmails.length
      ? salesReps.filter(r => typedRepEmails.includes(r.email) && eligible(r))
      : [];

    // 3. Fallback: all available reps with capacity
    const eligibleReps = salesReps.filter(eligible);
    const pool = routedReps.length > 0 ? routedReps : (typedReps.length > 0 ? typedReps : eligibleReps);
    if (pool.length === 0) return { email: '', name: '' };

    // Pick the rep with the fewest open leads
    const repCounts = {};
    pool.forEach(r => { repCounts[r.email] = openCountByRep[r.email] || 0; });

    const minRep = pool.reduce((prev, curr) =>
      (repCounts[curr.email] || 0) < (repCounts[prev.email] || 0) ? curr : prev
    );

    return { email: minRep.email, name: minRep.full_name };
  };

  const createMutation = useMutation({
    mutationFn: async (data) => {
      // Only the roles the Lead entity allows may send the assignment fields;
      // everyone else saves without them (a consultant then claims the lead).
      const canAssign = canWriteLeadAssignment(currentUser);
      const claimSelf = !canAssign && isSalesConsultant(currentUser);
      const lead = await base44.entities.Lead.create(canAssign ? data : withoutLeadAssignment(data));
      if (claimSelf) await claimLeadForSelf(lead.id);
      // Saving a site visit date no longer creates a quote — the rep creates the
      // quote explicitly from the lead's details when they're ready to price it.
      return { lead, quoteId: null };
    },
    onSuccess: ({ lead, quoteId }) => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      closeForm();
      if (quoteId) setQuotePrompt({ leadId: lead.id, quoteId });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data, previousPhone, previousAssignedEmail }) => {
      const visitBefore = leads.find(l => l.id === id)?.site_visit_date;
      await base44.entities.Lead.update(id, canWriteLeadAssignment(currentUser) ? data : withoutLeadAssignment(data));
      // New UI: a changed site visit date is recorded in the lead's Activity
      if (data.site_visit_date !== undefined) await logSiteVisitChange({ leadId: id, previous: visitBefore, next: data.site_visit_date, user: currentUser });
      // Keep linked quotes' customer phone (and email) in sync when the lead's number changes,
      // so the quote builder SMS dialog shows the updated number.
      if ((data.phone !== undefined && data.phone !== previousPhone) || data.city !== undefined || data.postal_code !== undefined) {
        try { await base44.functions.invoke('syncLeadContactToQuotes', { lead_id: id }); } catch {}
      }
      // When the assigned rep changes, email the new consultant a "new lead" notification.
      const prevEmail = (previousAssignedEmail || '').trim().toLowerCase();
      const newEmail = (data.assigned_to_email || '').trim().toLowerCase();
      if (newEmail && newEmail !== prevEmail) {
        try {
          await base44.functions.invoke('notifyLeadReassigned', {
            lead_id: id,
            assigned_to_email: data.assigned_to_email,
            assigned_to_name: data.assigned_to_name,
            assigned_by_email: currentUser?.email || '',
          });
        } catch (notifyErr) {
          console.warn('notifyLeadReassigned failed:', notifyErr?.message || notifyErr);
        }
      }
    },
    // Optimistically apply the edit to the cached lead list so the UI reflects it instantly
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: ['leads'] });
      const previousLeads = queryClient.getQueriesData({ queryKey: ['leads'] });
      queryClient.setQueriesData({ queryKey: ['leads'] }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map(l => (l.id === id ? { ...l, ...data } : l));
      });
      return { previousLeads };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousLeads) {
        context.previousLeads.forEach(([key, val]) => queryClient.setQueryData(key, val));
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quote'] });
      closeForm();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.functions.invoke('deleteLeadCascade', { lead_id: id }),
    // Optimistically remove the lead from the cached list before the server confirms
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['leads'] });
      const previousLeads = queryClient.getQueriesData({ queryKey: ['leads'] });
      queryClient.setQueriesData({ queryKey: ['leads'] }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.filter(l => l.id !== id);
      });
      return { previousLeads };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousLeads) {
        context.previousLeads.forEach(([key, val]) => queryClient.setQueryData(key, val));
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['quotes-for-leads'] });
    },
  });

  // Quick actions for LeadsTable rows
  const handleQuickEmail = (lead) => {
    if (!lead?.email) return;
    window.location.href = `mailto:${lead.email}`;
  };
  // After the quick "Log Call" popover logs the phone_call activity in place
  // (same as Action Items & Activities), refresh the activity-driven banners.
  const handleQuickLogCall = (lead) => {
    queryClient.invalidateQueries({ queryKey: ['lead-activities-for-flag'] });
    queryClient.invalidateQueries({ queryKey: ['upcomingActivities'] });
  };
  const handleQuickCreateQuote = async (lead) => {
    try {
      const res = await base44.functions.invoke('createQuoteFromLead', { lead_id: lead.id });
      const quoteId = res?.data?.quote_id || res?.data?.quoteId;
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      if (quoteId) setQuotePrompt({ leadId: lead.id, quoteId });
    } catch (err) {
      console.error('Quick create quote failed:', err);
    }
  };
  const handleQuickMoveToSold = (lead) => {
    if (lead.status === 'Sold') return;
    updateMutation.mutate({ id: lead.id, data: { status: 'Sold' } });
  };

  const openCreate = () => {
    setEditingLead(null);
    setIsPrivateLead(false);
    setReasonError(false);
    setForm({
      ...EMPTY_FORM,
      // Pre-assign to self if sales rep
      assigned_to_email: !isAdmin && currentUser ? currentUser.email : '',
      assigned_to_name: !isAdmin && currentUser ? currentUser.full_name : '',
      // Pre-populate region from user's assigned region
      region: currentUser?.region || '',
    });
    setShowForm(true);
  };

  const openEdit = async (lead) => {
    // Fetch lead number if not present (for backwards compatibility)
    let leadNumber = lead.lead_number;
    if (!leadNumber && lead.id) {
      try {
        const res = await base44.functions.invoke('generateLeadNumber');
        leadNumber = res.data.lead_number;
      } catch (err) {
        console.error('Failed to generate lead number for existing lead:', err);
      }
    }
    setEditingLead(lead);
    setForm({
      booking_id: lead.booking_id || '',
      customer_name: lead.customer_name || '',
      email: lead.email || '',
      phone: lead.phone || '',
      address: lead.address || '',
      city: lead.city || '',
      postal_code: lead.postal_code || '',
      lead_type: lead.lead_type || '',
      renovation_type: lead.renovation_type || '',
      project_type: lead.project_type || '',
      region: lead.region || '',
      store_number: lead.store_number || '',
      store_name: lead.store_name || '',
      assigned_to_email: lead.assigned_to_email || '',
      assigned_to_name: lead.assigned_to_name || '',
      status: lead.status || 'New',
      closing_reason_category: lead.closing_reason_category || '',
      closing_reason_notes: lead.closing_reason_notes || '',
      notes: lead.notes || '',
      source: lead.source || '',
      site_visit_date: lead.site_visit_date || '',
      site_visit_time_window: lead.site_visit_time_window || '',
      site_visit_start_time: lead.site_visit_start_time || '',
      site_visit_end_time: lead.site_visit_end_time || '',
      lead_number: leadNumber || '',
    });
    setShowForm(true);
  };

  const closeForm = () => { setShowForm(false); setEditingLead(null); setDuplicateWarning(null); setReasonError(false); };

  const handleSubmit = async () => {
    const bookingIdValue = isPrivateLead && !form.booking_id ? generatePrivateLeadNumber() : form.booking_id;
    if (!form.customer_name.trim() || !bookingIdValue || !form.email.trim() || !form.address.trim() || !form.city.trim() || !form.postal_code.trim() || (!isPrivateLead && !form.store_number) || !form.lead_type) return;
    // Lost and No Opportunity may never be saved without a reason code.
    if (requiresClosingReason(form.status) && !form.closing_reason_category) {
      setReasonError(true);
      return;
    }
    // On Hold / Pending: a check-back date, or "not sure" ticked (owner, 2026-12-14).
    if (needsCheckBack(form.status) && !checkBackAnswered(form)) {
      setReasonError(true);
      return;
    }
    // Stamp when the closing reason was actually recorded — a reason entered
    // days after the lead was closed keeps its own date.
    const reasonStamp = requiresClosingReason(form.status) &&
      ((form.closing_reason_category || '') !== (editingLead?.closing_reason_category || '') ||
        (form.closing_reason_notes || '') !== (editingLead?.closing_reason_notes || ''))
      ? new Date().toISOString()
      : undefined;
    if (editingLead) {
      updateMutation.mutate({
        id: editingLead.id,
        data: { ...form, ...(reasonStamp ? { closing_reason_updated_at: reasonStamp } : {}) },
        previousPhone: editingLead.phone,
        previousAssignedEmail: editingLead.assigned_to_email,
      });
      return;
    }

    const nameLower = form.customer_name.toLowerCase().trim();
    // Generic inboxes (info@homedepot.com, na@noname.com, 123@email.com) are
    // never used to detect a duplicate — they identify no one.
    const emailLower = customerMatchEmail(form.email);

    // Duplicate: same booking_id, same email, or same name+address
    const exactDupe = leads.find(l => {
      if (form.booking_id && l.booking_id && l.booking_id === form.booking_id) return true;
      if (emailLower && customerMatchEmail(l.email) === emailLower && l.customer_name?.toLowerCase().trim() === nameLower) return true;
      return false;
    });
    if (exactDupe) {
      setDuplicateWarning(exactDupe);
      return;
    }

    // Same customer name → link new quote under their existing lead instead of creating a duplicate
    const parentLead = nameLower
      ? leads.find(l =>
          l.customer_name?.toLowerCase().trim() === nameLower &&
          !l.parent_lead_id
        )
      : null;

    // Generate lead number for new leads
    let leadNumber = null;
    try {
      const res = await base44.functions.invoke('generateLeadNumber');
      leadNumber = res.data.lead_number;
    } catch (err) {
      console.error('Failed to generate lead number:', err);
    }

    createMutation.mutate({
      ...form,
      ...(reasonStamp ? { closing_reason_updated_at: reasonStamp } : {}),
      email: (form.email || '').trim().toLowerCase(),
      booking_id: bookingIdValue,
      source: isPrivateLead ? 'Private Lead' : form.source,
      parent_lead_id: parentLead ? parentLead.id : undefined,
    });
  };

  // New UI: every lead is its own row. Before, a customer's other leads were folded into a
  // panel under one "main" row. Leads of the same customer are now marked "Repeat" instead,
  // and listed together under the Repeat customers tab (rule: src/lib/repeatCustomers.js).
  const repeatIndex = useMemo(() => repeatCustomerIndex(leads), [leads]);

  // The Leads search matches a customer's first or last name, a lead number,
  // a Home Depot Booking ID No. or a phone number — nothing else. Every word
  // typed has to appear in the customer's name, so "smith jane" finds
  // "Jane Smith", and the query's digits are matched against the lead number,
  // booking ID and phone, so "1192", "Q260629-1192", "701697076" and
  // "555-1234" all work. Email, address and rep no longer pull in leads.
  const searchQuery = useMemo(() => {
    const text = search.trim().toLowerCase();
    return { tokens: text.split(/\s+/).filter(Boolean), digits: text.replace(/\D/g, '') };
  }, [search]);

  const matchesSearch = (l) => {
    if (!searchQuery.tokens.length) return true;
    const name = (l.customer_name || '').toLowerCase();
    if (name && searchQuery.tokens.every(token => name.includes(token))) return true;
    if (searchQuery.digits.length < 2) return false;
    return [l.lead_number, l.booking_id, l.phone].some(value =>
      value ? String(value).replace(/\D/g, '').includes(searchQuery.digits) : false
    );
  };

  // Leads with no activity in 48h+ (same logic as NonactionedLeadsBanner)
  const staleLeadIds = useMemo(() => new Set(staleLeads(leads, allLeadActivities, allQuotes).map((x) => x.lead.id)), [leads, allLeadActivities, allQuotes]);

  // withStatus=false leaves out the status and "No activity 48h+" filters (the Needs attention tab has its own chips).
  const matchesOtherFilters = (l, withStatus = true) => {
    const matchStatus = !withStatus || matchesStatus(l.status, statusFilter);
    const matchLeadType = leadTypeFilter === 'all' || l.lead_type === leadTypeFilter;
    const matchReno = renoFilter === 'all' || l.renovation_type === renoFilter;
    const matchRep = repFilter === 'all' || l.assigned_to_email === repFilter;
    const matchRegion = (regionFilter === 'all' || l.region === regionFilter) && regionScope.inScope(l.region);
    const matchSourceGroup = matchesLeadSourceGroup(l, sourceGroupFilter);
    const matchStale = !withStatus || !staleOnly || staleLeadIds.has(l.id);
    const leadDate = l.date_lead_captured || (l.created_date ? l.created_date.slice(0, 10) : null);
    const matchDateFrom = !dateFrom || (leadDate && leadDate >= dateFrom);
    const matchDateTo = !dateTo || (leadDate && leadDate <= dateTo);
    return matchStatus && matchLeadType && matchReno && matchRep && matchRegion && matchSourceGroup && matchStale && matchDateFrom && matchDateTo;
  };

  // Funnel filter from ERP & POS tab (?funnel=open|quoted_not_sold|lost)
  const funnelParam = searchParams.get('funnel');
  const funnelLeadIds = useMemo(() => {
    if (!funnelParam) return null;
    const quotesByLead = {};
    allQuotes.forEach(q => { if (q.lead_id) (quotesByLead[q.lead_id] ||= []).push(q); });
    const ids = new Set();
    leads.forEach(l => {
      const ls = l.status;
      const lqs = quotesByLead[l.id] || [];
      if (funnelParam === 'lost') {
        if (ls === 'Lost' || ls === 'No Opportunity') ids.add(l.id);
      } else if (funnelParam === 'open') {
        if (ls !== 'Sold' && ls !== 'Lost' && ls !== 'No Opportunity' && lqs.length === 0) ids.add(l.id);
      } else if (funnelParam === 'quoted_not_sold') {
        if (ls !== 'Sold' && lqs.length > 0 && !lqs.some(q => q.status === 'Sold' || q.status === 'Sold Paid in Full')) ids.add(l.id);
      }
    });
    return ids;
  }, [funnelParam, leads, allQuotes]);
  const funnelLabel = funnelParam === 'open' ? 'Open Leads (unquoted)'
    : funnelParam === 'quoted_not_sold' ? 'Quoted, Not Sold'
    : funnelParam === 'lost' ? 'Lost leads'
    : null;

  // Worked out once per change of the leads or a filter, not on every redraw (tab switches were slow).
  const baseLeads = useMemo(() => leads.filter((l) => {
    if (funnelLeadIds && !funnelLeadIds.has(l.id)) return false;
    return matchesSearch(l) && matchesOtherFilters(l, false);
  }), [leads, funnelLeadIds, searchQuery, leadTypeFilter, renoFilter, repFilter, regionFilter, regionScope, sourceGroupFilter, dateFrom, dateTo]);
  const filtered = useMemo(
    () => baseLeads.filter((l) => matchesStatus(l.status, statusFilter) && (!staleOnly || staleLeadIds.has(l.id))),
    [baseLeads, statusFilter, staleOnly, staleLeadIds]
  );

  // New UI: for a consultant, one "next step" per lead and a "Needs you now" view,
  // using the same rules as the Today page (src/lib/consultantWork.js).
  // A sales manager gets the same rules across the leads of every consultant in their regions.
  const isConsultantView = currentUser?.role === 'user';
  const isManagerView = isSalesManager;
  const isWorkView = isConsultantView || isManagerView;
  const workLeads = useMemo(() => (isManagerView ? leads.filter((l) => regionScope.inScope(l.region)) : leads), [isManagerView, leads, regionScope]);
  const sentQuoteIds = useMemo(() => {
    if (!isWorkView) return [];
    const ids = new Set(workLeads.map((l) => l.id));
    return allQuotes.filter((q) => q.status === 'Sent' && (isConsultantView || ids.has(q.lead_id))).map((q) => q.id);
  }, [isWorkView, isConsultantView, workLeads, allQuotes]);
  const quoteViews = useQuoteEngagement(sentQuoteIds);
  const workQuotes = useMemo(() => {
    if (!isManagerView) return allQuotes;
    const ids = new Set(workLeads.map((l) => l.id));
    return allQuotes.filter((q) => (q.lead_id ? ids.has(q.lead_id) : regionScope.inScope(q.region)));
  }, [isManagerView, allQuotes, workLeads, regionScope]);
  // Set-aside items are kept apart: closed leads ("Closed leads (ignored)") and On Hold /
  // Pending leads before their check-back date ("Check back later"). Owner, 2026-12-14, O29.
  const allWorkItems = useMemo(() => (isWorkView
    ? doNowItems({ leads: workLeads, contacts: allLeadActivities, followUps: isManagerView ? teamFollowUps : myFollowUps, quotes: workQuotes, views: quoteViews, includeSetAside: true })
    : NO_ROWS), [isWorkView, isManagerView, workLeads, allLeadActivities, teamFollowUps, myFollowUps, workQuotes, quoteViews]);
  const nextSteps = useMemo(() => (isWorkView ? nextStepByLead(workLeads, allQuotes, allWorkItems) : null), [isWorkView, workLeads, allQuotes, allWorkItems]);
  const needsIds = useMemo(() => new Set(allWorkItems.filter((i) => !setAsideOf(i)).map((i) => i.lead?.id || i.quote?.lead_id).filter(Boolean)), [allWorkItems]);
  const closedNeedsIds = useMemo(() => new Set(allWorkItems.filter((i) => setAsideOf(i) === 'closed').map((i) => i.lead.id)), [allWorkItems]);
  const laterNeedsIds = useMemo(() => new Set(allWorkItems.filter((i) => setAsideOf(i) === 'later').map((i) => i.lead.id)), [allWorkItems]);
  const [leadView, setLeadView] = useState('all');
  const [workChip, setWorkChip] = useState('all');
  // Repeat customers is a filter (on either tab), not a tab of its own.
  const [repeatOnly, setRepeatOnly] = useState(false);
  // Needs attention ignores the status chips: only open leads can need attention.
  const needsBase = useMemo(() => (isWorkView ? baseLeads.filter((l) => needsIds.has(l.id)) : NO_ROWS), [isWorkView, baseLeads, needsIds]);
  const closedNeeds = useMemo(() => (isWorkView ? baseLeads.filter((l) => closedNeedsIds.has(l.id) && !needsIds.has(l.id)) : NO_ROWS), [isWorkView, baseLeads, closedNeedsIds, needsIds]);
  const laterNeeds = useMemo(() => (isWorkView ? baseLeads.filter((l) => laterNeedsIds.has(l.id) && !needsIds.has(l.id)) : NO_ROWS), [isWorkView, baseLeads, laterNeedsIds, needsIds]);
  const workChips = useMemo(() => {
    const counts = {};
    for (const l of needsBase) {
      if (repeatOnly && !repeatIndex.groupOf.has(l.id)) continue;
      const kind = nextSteps?.[l.id]?.kind;
      const chip = WORK_CHIPS.find((c) => c.kinds.includes(kind));
      if (chip) counts[chip.id] = (counts[chip.id] || 0) + 1;
    }
    const closedCount = closedNeeds.filter((l) => !repeatOnly || repeatIndex.groupOf.has(l.id)).length;
    const laterCount = laterNeeds.filter((l) => !repeatOnly || repeatIndex.groupOf.has(l.id)).length;
    return [
      ...WORK_CHIPS.filter((c) => counts[c.id] || c.id === workChip).map((c) => ({ id: c.id, label: c.label, title: c.title, count: counts[c.id] || 0 })),
      ...(laterCount || workChip === 'later' ? [{ id: 'later', label: 'Check back later', title: 'On Hold or Pending leads whose check-back date is still ahead. They come back to Needs attention on that date.', count: laterCount }] : []),
      ...(closedCount || workChip === 'closed' ? [{ id: 'closed', label: 'Closed leads (ignored)', title: 'Lost or No Opportunity leads with something still pending (an unopened quote, a follow-up). They are left out of Needs attention; shown here only.', count: closedCount }] : []),
    ];
  }, [needsBase, closedNeeds, laterNeeds, nextSteps, workChip, repeatOnly, repeatIndex]);
  const needsLeads = useMemo(() => {
    if (workChip === 'closed') return closedNeeds;
    if (workChip === 'later') return laterNeeds;
    const chip = WORK_CHIPS.find((c) => c.id === workChip);
    return chip ? needsBase.filter((l) => chip.kinds.includes(nextSteps?.[l.id]?.kind)) : needsBase;
  }, [needsBase, closedNeeds, laterNeeds, nextSteps, workChip]);
  const onNeedsTab = isWorkView && leadView === 'needs';
  const tabLeads = onNeedsTab ? needsLeads : filtered;
  const tabRepeatLeads = useMemo(() => tabLeads.filter((l) => repeatIndex.groupOf.has(l.id)), [tabLeads, repeatIndex]);
  const tableLeads = repeatOnly ? tabRepeatLeads : tabLeads;
  const statusChips = useMemo(() => ['New', 'In Progress', { id: 'Hold', label: 'On Hold / Pending' }, 'Lost', 'Sold', 'No Opportunity', ...(leads.some((l) => l.status === 'Cancelled') ? ['Cancelled'] : [])], [leads]);

  // Stats for admin
  const repStats = (isAdmin || isDataAdmin) ? salesReps.map(rep => ({
    ...rep,
    count: leads.filter(l => l.assigned_to_email === rep.email).length,
  })) : [];

  if (!currentUser) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div>
      {/* Header — hidden when a Sales tab forces a specific view */}
      {!isForced && (
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-foreground">Leads</h1>
            <ManagerRegionSwitch scope={regionScope} />
          </div>
          {/* New UI: a consultant sees the count on the "All leads" switch instead */}
          {currentUser?.role !== 'user' && (
          <p className="text-sm text-muted-foreground mt-1">
            {t(canSeeAllLeads ? 'leads.countTotal' : 'leads.countAssigned', { n: filtered.length })}
          </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <Button variant="outline" onClick={() => setShowImport(true)} className="gap-2">
              <Upload className="w-4 h-4" /> {label('Import CSV')}
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => exportLeadsToExcel(filtered, {
              filterLabel: [statusFilter !== 'All' ? `Status: ${statusFilter}` : null, renoFilter !== 'all' ? `Type: ${renoFilter}` : null, repFilter !== 'all' ? `Rep: ${repFilter}` : null, regionFilter !== 'all' ? `Region: ${regionFilter}` : null].filter(Boolean).join(' · ') || 'All leads',
            })}
            disabled={filtered.length === 0}
            className="gap-2"
          >
            <FileDown className="w-4 h-4" /> {label('Export Excel')}
          </Button>
          <Button variant="outline" onClick={() => setShowNewQuoteDialog(true)} className="gap-2">
            <FileText className="w-4 h-4" /> {label('Create Quote')}
          </Button>
          <Button onClick={openCreate} className="gap-2 shadow-lg shadow-primary/20">
            <Plus className="w-4 h-4" /> {label('Add Lead')}
          </Button>
        </div>
      </div>
      )}

      {/* New UI: title, then what needs doing, then the filters for the list below */}
      {activeView === 'leads' && (
        <div className="mb-4 flex flex-wrap items-center gap-2" role="tablist" aria-label="Which leads" data-testid="lead-view-switch">
          {[
            { id: 'all', label: `All leads (${filtered.length})` },
            ...(isWorkView ? [{ id: 'needs', label: `${isManagerView ? 'Needs attention' : 'Needs you now'} (${needsBase.length})` }] : []),
          ].map((o) => (
            <button
              key={o.id}
              type="button"
              role="tab"
              aria-selected={leadView === o.id}
              title={o.title}
              data-testid={`lead-view-${o.id}`}
              onClick={() => setLeadView(o.id)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${leadView === o.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:bg-muted'}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
      {activeView === 'leads' && !isWorkView && (
        <>
        {/* Action items & stale-lead alerts — side by side so they don't stack and split the table */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6 items-start">
          {!isDataAdmin && (
            <UpcomingActivities
              currentUser={currentUser}
              leads={filtered}
              isAdmin={isAdmin}
              onLeadClick={lead => setSelectedLeadId(lead?.id || null)}
            />
          )}
          <div className={isDataAdmin ? 'lg:col-span-2' : ''}>
            <NonactionedLeadsBanner
              leads={filtered}
              leadActivities={allLeadActivities}
              quotes={allQuotes}
              onLeadClick={lead => setSelectedLeadId(lead?.id || null)}
            />
          </div>
        </div>
  
        </>
      )}

      {/* Global Filters — under the title and action items (new UI) */}
      <LeadsGlobalFilters
        search={search} setSearch={setSearch}
        statusFilter={statusFilter} setStatusFilter={setStatusFilter}
        renoFilter={renoFilter} setRenoFilter={setRenoFilter}
        repFilter={repFilter} setRepFilter={setRepFilter}
        regionFilter={regionFilter} setRegionFilter={setRegionFilter}
        dateFrom={dateFrom} setDateFrom={setDateFrom}
        dateTo={dateTo} setDateTo={setDateTo}
        staleOnly={staleOnly} setStaleOnly={setStaleOnly}
        leadTypeFilter={leadTypeFilter} setLeadTypeFilter={setLeadTypeFilter}
        renovationTypes={RENOVATION_TYPES}
        leadTypes={LEAD_TYPES}
        repOptions={repOptions}
        showAdminFilters={canSeeAllLeads}
        filteredCount={tableLeads.length}
        statuses={statusChips}
        workChips={onNeedsTab ? workChips : null}
        workChip={workChip}
        setWorkChip={setWorkChip}
        repeatOnly={repeatOnly}
        setRepeatOnly={setRepeatOnly}
        repeatCount={tabRepeatLeads.length}
        hideSearch={hideSearch}
        hideStatus={hideSearch}
      />

      {/* Funnel filter banner (from ERP & POS tab) */}
      {funnelLabel && (
        <div className="mb-4 flex items-center gap-2 px-4 py-2.5 rounded-lg bg-primary/10 border border-primary/20">
          <Filter className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium text-primary">Funnel filter: {funnelLabel}</span>
          <button
            onClick={() => setSearchParams(params => { params.delete('funnel'); return params; }, { replace: true })}
            className="ml-auto text-xs text-muted-foreground hover:text-foreground underline"
          >
            Clear
          </button>
        </div>
      )}



      {/* Analytics View */}
      {activeView === 'analytics' && (
        <LeadsAnalytics leads={filtered} salesReps={salesReps} isAdmin={isAdmin || isDataAdmin} showRepPerformance={isAdmin} />
      )}

      {/* Regions View */}
      {activeView === 'regions' && (isAdmin || isSalesManager) && (
        <RegionDashboard leads={filtered} quotes={allQuotes} salesReps={salesReps} />
      )}

      {/* Calendar View */}
      {activeView === 'calendar' && (
        <FollowUpCalendar
          currentUser={currentUser}
          leads={filtered}
          onLeadClick={lead => setSelectedLeadId(lead?.id || null)}
        />
      )}

      {activeView === 'leads' && <>
      {/* Leads Table */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <UserCheck className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No leads found</p>
        </Card>
      ) : (
        <LeadsTable
          leads={tableLeads}
          nextSteps={nextSteps}
          showAssigned={isManagerView}
          repeatIndex={repeatIndex}
          groupRepeats={repeatOnly}
          allQuotes={allQuotes}
          allReports={allReports}
          allMaterialOrders={allMaterialOrders}
          onlineOrderDateByQuote={onlineOrderDateByQuote}
          usersByEmail={usersByEmail}
          isAdmin={isAdmin || isDataAdmin}
          onOpen={lead => setSelectedLeadId(lead?.id || null)}
          onOpenTab={(lead, tab) => { setSelectedLeadInitialTab(tab || 'overview'); setSelectedLeadId(lead?.id || null); }}
          onEdit={openEdit}
          onDelete={id => setDeleteTarget(id)}
          onBulkDelete={ids => setBulkDeleteTarget(ids)}
          onQuickEmail={handleQuickEmail}
          onQuickLogCall={handleQuickLogCall}
          onQuickCreateQuote={handleQuickCreateQuote}
          onQuickMoveToSold={handleQuickMoveToSold}
        />
      )}

      </> }

      {/* Bulk Import Dialog */}
      {isAdmin && (
        <BulkImportDialog
          open={showImport}
          onClose={() => setShowImport(false)}
          existingLeads={leads}
          salesReps={salesReps}
          stores={stores}
          onImportComplete={() => queryClient.invalidateQueries({ queryKey: ['leads'] })}
        />
      )}

      {/* Lead Detail Dialog */}
      <LeadDetailDialog
        lead={selectedLead}
        open={!!selectedLead}
        onClose={() => { setSelectedLeadId(null); setSelectedLeadInitialTab('overview'); }}
        currentUser={currentUser}
        onLeadUpdate={() => queryClient.invalidateQueries({ queryKey: ['leads'] })}
        allLeads={leads}
        initialTab={selectedLeadInitialTab}
      />

      {/* Delete Lead Confirmation */}
      <ConfirmDeleteDialog
        open={!!deleteTarget}
        title="Delete this lead?"
        description="This will permanently remove the lead and all quotes tied to it, and cannot be undone. Are you sure?"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          deleteMutation.mutate(deleteTarget);
          setDeleteTarget(null);
        }}
      />

      {/* Bulk Delete Confirmation */}
      <ConfirmDeleteDialog
        open={!!bulkDeleteTarget}
        title={`Delete ${bulkDeleteTarget?.length || 0} lead${(bulkDeleteTarget?.length || 0) !== 1 ? 's' : ''}?`}
        description={`This will permanently remove ${bulkDeleteTarget?.length || 0} lead${(bulkDeleteTarget?.length || 0) !== 1 ? 's' : ''} and all quotes tied to them, and cannot be undone. Are you sure?`}
        onCancel={() => setBulkDeleteTarget(null)}
        onConfirm={() => {
          (bulkDeleteTarget || []).forEach(id => deleteMutation.mutate(id));
          setBulkDeleteTarget(null);
        }}
      />

      {/* New Quote Dialog */}
      <NewQuoteDialog open={showNewQuoteDialog} onOpenChange={setShowNewQuoteDialog} />

      {/* Quote Created Prompt Dialog */}
      <Dialog open={!!quotePrompt} onOpenChange={() => setQuotePrompt(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Hammer className="w-5 h-5 text-primary" />
              Quote Created!
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            A quote has been created for this lead with its details filled in. What would you like to do next?
          </p>
          <div className="flex flex-col gap-3 mt-2">
            <Link to={`/quote/${quotePrompt?.quoteId}`} onClick={() => setQuotePrompt(null)}>
              <Button className="w-full gap-2">
                <Hammer className="w-4 h-4" /> Build Quote
              </Button>
            </Link>
            <Link to={`/quote/${quotePrompt?.quoteId}?loadTemplate=true`} onClick={() => setQuotePrompt(null)}>
              <Button variant="outline" className="w-full gap-2">
                <FileText className="w-4 h-4" /> Load from Template
              </Button>
            </Link>
            <Button variant="ghost" className="w-full" onClick={() => setQuotePrompt(null)}>
              Maybe Later
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        {/* New UI: a wide window with the fields in sections, Save always in view (was a narrow pop-up) */}
        <DialogContent className="max-w-5xl w-[96vw] max-h-[92vh] overflow-y-auto pb-0" data-testid="lead-form-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-primary" />
              {editingLead ? 'Edit Lead' : 'Add Lead'}
            </DialogTitle>
          </DialogHeader>
          <LeadFormFields
            form={form}
            setForm={setForm}
            editingLead={editingLead}
            isPrivateLead={isPrivateLead}
            onPrivateLeadChange={setIsPrivateLead}
            onClearWarning={() => setDuplicateWarning(null)}
            duplicateWarning={duplicateWarning}
            autoAssign={autoAssign}
            reasonError={reasonError}
            wide
          />
          <DialogFooter className="sticky bottom-0 -mx-6 mt-2 border-t bg-background px-6 py-3">
            <Button variant="outline" onClick={closeForm}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={!form.customer_name.trim() || (!isPrivateLead && !form.booking_id.trim()) || !form.email.trim() || !form.address.trim() || !form.city.trim() || !form.postal_code.trim() || !form.lead_type || (!isPrivateLead && !form.store_number) || !!duplicateWarning || createMutation.isPending || updateMutation.isPending}>
              {editingLead ? 'Save Changes' : 'Add Lead'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}